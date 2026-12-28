import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as analytics } from "@/app/api/analytics/route";
import { POST as webhook } from "@/app/api/webhooks/agent/route";
import { POST as decide } from "@/app/api/tasks/[id]/approvals/[approvalId]/route";
import { POST as action } from "@/app/api/tasks/[id]/[action]/route";
import { GET as listEvents } from "@/app/api/tasks/[id]/events/route";
import { GET as detail, DELETE as remove } from "@/app/api/tasks/[id]/route";
import { GET as screenshot } from "@/app/api/tasks/[id]/screenshots/[screenshotId]/route";
import { POST as rerun } from "@/app/api/tasks/[id]/rerun/route";
import { GET as list, POST as create } from "@/app/api/tasks/route";
import { POST as runWorkflow } from "@/app/api/workflows/[id]/run/route";
import { POST as createWorkflow } from "@/app/api/workflows/route";
import { signatureHeaders, verifySignature } from "@/lib/signing";
import { Task, TaskEvent, UsageRecord } from "@/models";
import { call, signUp } from "../helpers";

const PATH = "/api/webhooks/agent";
let engine; // stands in for the Python service; the real one is covered by the end-to-end run

beforeEach(async () => {
  engine = vi.fn(async () => Response.json({ ok: true }, { status: 202 }));
  vi.stubGlobal("fetch", engine);
  await signUp();
});
afterEach(() => vi.unstubAllGlobals());

const newTask = async (extra = {}, headers) =>
  call(create, { method: "POST", headers, body: { prompt: "Find the opening hours of the city library", ...extra } });

let seq = 0;
const ev = (type, payload, extra = {}) => ({ seq: ++seq, type, at: new Date().toISOString(), payload, ...extra });
function deliver(taskId, events, { secret = process.env.AGENT_SERVICE_SECRET, path = PATH } = {}) {
  const body = JSON.stringify({ taskId, events });
  return call(webhook, { method: "POST", path: PATH, body, headers: signatureHeaders(secret, "POST", path, body) });
}
const verification = { status: "passed", summary: "Matches the page", issues: [] };
const resultEvent = () =>
  ev("result", {
    report: "# Done", columns: ["day", "hours"], rows: [["Mon", "9-5"]], sources: [{ url: "https://lib.example", title: "Library" }],
    verification, usage: { provider: "anthropic", model: "m", inputTokens: 100, outputTokens: 20, steps: 3, durationMs: 5000 },
  });

describe("creating tasks", () => {
  it("stores the task and sends the engine a signed request", async () => {
    const { status, data } = await newTask();
    expect(status).toBe(201);
    expect(data.status).toBe("queued");
    const [url, init] = engine.mock.calls[0];
    expect(String(url)).toBe("http://agent.test/v1/tasks");
    expect(JSON.parse(init.body)).toMatchObject({ taskId: data.id, policy: { maxSteps: 30, approvalMode: "consequential" } });
    expect(verifySignature(process.env.AGENT_SERVICE_SECRET, new Headers(init.headers), "POST", "/v1/tasks", init.body)).toBe(true);
  });

  it("creates one task for concurrent submits with the same idempotency key", async () => {
    const headers = { "idempotency-key": "same-key-123" };
    const results = await Promise.all([newTask({}, headers), newTask({}, headers), newTask({}, headers)]);
    expect(new Set(results.map((r) => r.data.id)).size).toBe(1);
    expect(await Task.countDocuments()).toBe(1);
  });

  it("keeps the task pending when the engine is down, then retries under the same id", async () => {
    engine.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const { data } = await newTask();
    expect(data).toMatchObject({ status: "pending", dispatchError: expect.stringContaining("not reachable") });
    const retried = await call(action, { method: "POST", params: { id: data.id, action: "retry" } });
    expect(retried.data).toMatchObject({ status: "queued", dispatchError: null });
    expect(JSON.parse(engine.mock.calls[1][1].body).taskId).toBe(data.id);
  });

  it("caps active tasks per user", async () => {
    for (let i = 0; i < 3; i++) await newTask();
    expect(await newTask()).toMatchObject({ status: 409, error: { code: "TOO_MANY_ACTIVE" } });
  });

  it("holds the cap under simultaneous requests", async () => {
    await Promise.all(Array.from({ length: 10 }, () => newTask()));
    expect(await Task.countDocuments()).toBeLessThanOrEqual(3);
  });

  it("rejects unsafe start URLs", async () => {
    for (const startUrl of ["javascript:alert(1)", "file:///etc/passwd", "https://user:pw@example.com"]) {
      expect((await newTask({ startUrl })).status).toBe(400);
    }
  });
});

describe("isolation", () => {
  it("hides tasks from other users", async () => {
    const { data } = await newTask();
    await signUp("intruder@example.com");
    const params = { id: data.id };
    expect((await call(detail, { params })).status).toBe(404);
    expect((await call(listEvents, { params })).status).toBe(404);
    expect((await call(action, { method: "POST", params: { ...params, action: "cancel" } })).status).toBe(404);
    expect((await call(remove, { method: "DELETE", params })).status).toBe(404);
    expect((await call(list)).data.total).toBe(0);
  });
});

describe("listing", () => {
  it("pages, filters and treats search text literally", async () => {
    await newTask({ prompt: "Compare prices (EUR) for bikes" });
    await newTask({ prompt: "Check the weather in Surat" });
    const search = (qs) => call(list, { path: `/api/tasks?${qs}` });
    expect((await search("q=%28eur%29")).data.items).toHaveLength(1);
    expect((await search("q=.*")).data.total).toBe(0);
    expect((await search("limit=1&page=2")).data).toMatchObject({ page: 2, pages: 2, total: 2 });
    expect((await search("status=active")).data.total).toBe(2);
    expect((await search("status=completed")).data.total).toBe(0);
  });
});

describe("engine callbacks", () => {
  it("rejects bad signatures, including one made for another path", async () => {
    const { data } = await newTask();
    const events = [ev("status", { status: "running" })];
    expect((await deliver(data.id, events, { secret: "x".repeat(40) })).status).toBe(401);
    expect((await deliver(data.id, events, { path: "/v1/tasks" })).status).toBe(401);
    expect(await TaskEvent.countDocuments()).toBe(0);
  });

  it("applies a full run once, even when it is delivered twice", async () => {
    const { data } = await newTask();
    const events = [
      ev("status", { status: "running" }),
      ev("session.started", { sessionId: "sess-1" }),
      ev("agent.started", { executionId: "ex-1" }, { agent: "planner" }),
      ev("agent.completed", { executionId: "ex-1", status: "succeeded", durationMs: 10, inputTokens: 100, outputTokens: 20, summary: "Planned" }, { agent: "planner" }),
      ev("action", { action: "navigate", outcome: "ok", detail: "" }, { agent: "executor", message: "Opened lib.example", url: "https://lib.example", progress: 40 }),
      ev("screenshot", { sessionId: "sess-1", title: "Library", mime: "image/jpeg", image: Buffer.from("jpeg-bytes").toString("base64") }, { url: "https://lib.example" }),
      resultEvent(),
      ev("status", { status: "completed" }),
    ];
    await deliver(data.id, events);
    expect((await deliver(data.id, events)).json).toMatchObject({ stop: false });

    const { data: view } = await call(detail, { params: { id: data.id } });
    expect(view.task).toMatchObject({ status: "completed", progress: 100, verification: "passed", currentUrl: "https://lib.example" });
    expect(view.executions).toHaveLength(1);
    expect(view.session).toMatchObject({ status: "closed", title: "Library" });
    expect(view.result.rows).toEqual([["Mon", "9-5"]]);
    expect(await TaskEvent.countDocuments()).toBe(events.length);
    expect(await UsageRecord.countDocuments()).toBe(1);

    const after = await call(listEvents, { params: { id: data.id }, path: `/x?after=${events[4].seq}` });
    expect(after.data.map((e) => e.type)).toEqual(["screenshot", "result", "status"]);
    expect(JSON.stringify(after.data)).not.toContain("image\":");

    const params = { id: data.id, screenshotId: view.session.screenshotId };
    const image = await screenshot(new Request("http://localhost:3000/x"), { params: Promise.resolve(params) });
    expect(await image.text()).toBe("jpeg-bytes");
    await signUp("intruder@example.com");
    expect((await call(screenshot, { params })).status).toBe(404);
  });

  it("ignores late events once a task is final", async () => {
    const { data } = await newTask();
    const running = ev("status", { status: "running" });
    await deliver(data.id, [running, ev("status", { status: "cancelled" })]);
    await deliver(data.id, [ev("status", { status: "running" }), running]);
    expect((await Task.findById(data.id)).status).toBe("cancelled");
  });

  it("tells the engine to stop a task cancelled before it was accepted", async () => {
    engine.mockRejectedValue(new Error("down"));
    const { data } = await newTask();
    const cancelled = await call(action, { method: "POST", params: { id: data.id, action: "cancel" } });
    expect(cancelled.data.status).toBe("cancelled");
    expect((await deliver(data.id, [ev("status", { status: "running" })])).json.stop).toBe(true);
  });

  it("cancels a running task at once when the engine is unreachable, and stops the engine when it comes back", async () => {
    for (const away of [() => Promise.reject(new Error("down")), async () => new Response("<html>tunnel offline</html>", { status: 404 })]) {
      engine.mockResolvedValue(Response.json({ ok: true }, { status: 202 }));
      const { data } = await newTask();
      await deliver(data.id, [ev("status", { status: "running" }), ev("agent.started", { executionId: `ex-${data.id}` }, { agent: "planner" })]);
      engine.mockImplementation(away);
      expect((await call(action, { method: "POST", params: { id: data.id, action: "cancel" } })).data.status).toBe("cancelled");
      expect((await call(detail, { params: { id: data.id } })).data.executions[0].status).toBe("failed");
      expect((await deliver(data.id, [resultEvent(), ev("status", { status: "completed" })])).json.stop).toBe(true);
      expect((await Task.findById(data.id)).status).toBe("cancelled");
    }
  });
});

describe("running a task again", () => {
  const finish = (id, rows) => deliver(id, [
    ev("status", { status: "running" }),
    ev("result", { ...resultEvent().payload, rows }),
    ev("status", { status: "completed" }),
  ]);

  it("copies the task and reports what changed since the last run", async () => {
    const { data: first } = await newTask({ startUrl: "https://lib.example", allowedDomains: ["lib.example"] });
    await finish(first.id, [["Mon", "9-5"], ["Tue", "9-5"]]);
    expect((await call(detail, { params: { id: first.id } })).data.changes).toBeNull();

    const again = () => call(rerun, { method: "POST", params: { id: first.id }, headers: { "idempotency-key": "again-123" } });
    const { data: second } = await again();
    expect((await again()).data.id).toBe(second.id);
    expect(second).toMatchObject({ prompt: first.prompt, startUrl: "https://lib.example", policy: { allowedDomains: ["lib.example"] }, status: "queued" });
    await finish(second.id, [["Mon", "10-5"], ["Tue", "9-5"], ["Wed", "9-1"]]);
    const { changes } = (await call(detail, { params: { id: second.id } })).data;
    expect(changes).toMatchObject({
      taskId: first.id, added: [["Wed", "9-1"]], removed: [], changed: [{ name: "Mon", cells: [{ column: "hours", before: "9-5", after: "10-5" }] }],
    });
    await signUp("intruder@example.com");
    expect((await call(rerun, { method: "POST", params: { id: first.id } })).status).toBe(404);
  });
});

describe("approvals", () => {
  const request = () =>
    ev("approval.requested", {
      approvalId: "appr-0001", action: "click", description: 'Click "Place order"', reason: "Purchase",
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
  const answer = (id, decision) =>
    call(decide, { method: "POST", params: { id, approvalId: "appr-0001" }, body: { decision } });

  it("forwards one decision and refuses a second", async () => {
    const { data } = await newTask();
    await deliver(data.id, [request(), ev("status", { status: "awaiting_approval" })]);
    expect((await answer(data.id, "approved")).data.status).toBe("approved");
    expect(engine.mock.lastCall[0].pathname).toBe(`/v1/tasks/${data.id}/approvals/appr-0001`);
    expect((await answer(data.id, "rejected")).status).toBe(409);
  });

  it("reopens the request if the engine did not receive the decision", async () => {
    const { data } = await newTask();
    await deliver(data.id, [request()]);
    engine.mockRejectedValueOnce(new Error("down"));
    expect((await answer(data.id, "approved")).status).toBe(502);
    expect((await answer(data.id, "approved")).status).toBe(200);
  });

  it("cannot be decided by someone else", async () => {
    const { data } = await newTask();
    await deliver(data.id, [request()]);
    await signUp("intruder@example.com");
    expect((await answer(data.id, "approved")).status).toBe(404);
  });
});

describe("workflows and analytics", () => {
  it("fills variables into the prompt and needs every one", async () => {
    const body = {
      name: "Price check", promptTemplate: "Find the price of {{product}} in {{currency}}",
      variables: [{ name: "product", label: "Product" }, { name: "currency", label: "Currency", defaultValue: "EUR" }],
    };
    const { data: workflow } = await call(createWorkflow, { method: "POST", body });
    const run = (variables) => call(runWorkflow, { method: "POST", params: { id: workflow.id }, body: { variables } });
    expect((await run({})).error.fields).toHaveProperty("product");
    expect((await run({ product: "a $& bike" })).data).toMatchObject({ prompt: "Find the price of a $& bike in EUR", workflowId: workflow.id });
    const bad = await call(createWorkflow, { method: "POST", body: { ...body, promptTemplate: "Look up {{unknown}} please" } });
    expect(bad.status).toBe(400);
  });

  it("aggregates only the user's own usage", async () => {
    const { data } = await newTask();
    await deliver(data.id, [ev("status", { status: "running" }), resultEvent(), ev("status", { status: "completed" })]);
    const mine = (await call(analytics, { path: "/x?days=7&timezone=Asia/Kolkata" })).data;
    expect(mine.totals).toMatchObject({ tasks: 1, completed: 1, inputTokens: 100, outputTokens: 20, steps: 3 });
    expect(mine.daily).toHaveLength(1);
    await signUp("other@example.com");
    expect((await call(analytics)).data.totals.tasks).toBe(0);
    expect((await call(analytics, { path: "/x?timezone=Mars" })).status).toBe(400);
  });
});
