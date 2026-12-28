import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { GET as detail } from "@/app/api/tasks/[id]/route";
import { GET as list, POST as create } from "@/app/api/tasks/route";
import { POST as agentHook } from "@/app/api/webhooks/agent/route";
import { POST as schedulerHook } from "@/app/api/webhooks/scheduler/route";
import { DatabaseUnavailable, soon } from "@/lib/mongodb";
import { route } from "@/lib/route";
import { signatureHeaders } from "@/lib/signing";
import { SystemStatus, Task } from "@/models";
import { tick } from "@/services/schedule.service";
import { call, settled, signUp } from "../helpers";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ago = (ms) => new Date(Date.now() - ms);
let engine;

beforeEach(async () => {
  engine = vi.fn(async () => Response.json({ ok: true }, { status: 202 }));
  vi.stubGlobal("fetch", engine);
  vi.spyOn(console, "error").mockImplementation(() => {});
  await signUp();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const newTask = async () => (await call(create, { method: "POST", body: { prompt: "Find the opening hours of the city library" } })).data;
const open = async (id) => (await call(detail, { params: { id } })).data;
const change = (id, values) => Task.collection.updateOne({ _id: new Task({ _id: id })._id }, { $set: values }); // also sets updatedAt
const signed = (handler, path, payload) => {
  const body = JSON.stringify(payload);
  return call(handler, { method: "POST", path, body, headers: signatureHeaders(process.env.AGENT_SERVICE_SECRET, "POST", path, body) });
};
const beat = (payload = {}) => signed(schedulerHook, "/api/webhooks/scheduler", payload);

describe("health report", () => {
  it("follows the heartbeat of the engine", async () => {
    expect((await call(health)).json).toMatchObject({ status: "degraded", parts: { api: { status: "ok" }, database: { status: "ok" }, worker: { status: "down", lastSeenAt: null } } });
    await beat({ workers: 2, running: 1, capacity: 2, provider: "gemini" });
    expect(await call(health)).toMatchObject({ status: 200, json: { status: "ok", parts: { queue: { status: "ok", waiting: 0 }, worker: { status: "ok", running: 1, capacity: 2 }, ai: { provider: "gemini" } } } });
    await SystemStatus.updateOne({}, { seenAt: ago(91_000) });
    expect((await call(health)).json).toMatchObject({ status: "degraded", parts: { worker: { status: "down" } } });
  });

  it("accepts the empty heartbeat of older engines, and notices an engine without workers", async () => {
    await beat();
    expect((await call(health)).json.parts.worker.status).toBe("ok");
    await beat({ workers: 0, running: 0, capacity: 2 });
    expect((await call(health)).json.parts).toMatchObject({ queue: { status: "ok" }, worker: { status: "down" } });
    expect((await beat({ workers: "many" })).status).toBe(400);
  });

  it("counts an engine that we cannot reach as offline until it answers again", async () => {
    await beat();
    engine.mockRejectedValue(new Error("tunnel down"));
    await newTask();
    expect((await call(health)).json.parts.worker.status).toBe("down");
    engine.mockImplementation(async () => Response.json({ status: "ok" }));
    await beat();
    expect((await call(health)).json.parts.worker.status).toBe("ok");
  });
});

describe("waiting in line", () => {
  it("shows the place among the tasks of all users", async () => {
    await beat({ workers: 1, running: 1, capacity: 1 });
    const first = await newTask();
    await signUp("second@example.com");
    const second = await newTask();
    expect((await open(second.id)).queue).toEqual({ position: 2, capacity: 1 });
    await signed(agentHook, "/api/webhooks/agent", { taskId: first.id, events: [{ seq: 1, type: "status", at: new Date().toISOString(), payload: { status: "running" } }] });
    expect((await open(second.id)).queue.position).toBe(1);
  });

  it("wakes a sleeping host and then starts the task", async () => {
    engine.mockImplementationOnce(async () => new Response("<h1>Bad Gateway</h1>", { status: 502 }));
    const task = await newTask();
    expect(task).toMatchObject({ status: "pending", waking: true });
    await settled();
    expect(engine.mock.calls.map(([url]) => url.pathname)).toEqual(["/v1/tasks", "/health", "/v1/tasks"]);
    expect((await open(task.id)).task).toMatchObject({ status: "queued", waking: false, dispatchError: null });
  });

  it("does not claim to wake an engine whose tunnel is offline", async () => {
    engine.mockImplementation(async () => new Response("ERR_NGROK_3200", { status: 404 }));
    expect(await newTask()).toMatchObject({ status: "pending", waking: false, dispatchError: expect.stringContaining("not reachable") });
    await settled();
    expect(engine).toHaveBeenCalledTimes(1);
  });

  it("starts waiting tasks when the engine is back", async () => {
    engine.mockRejectedValue(new Error("down"));
    const { id } = await newTask();
    expect(await open(id)).toMatchObject({ task: { status: "pending" }, queue: { position: 1 } });
    engine.mockImplementation(async () => Response.json({ ok: true }, { status: 202 }));
    await change(id, { updatedAt: ago(2 * MINUTE), createdAt: ago(2 * MINUTE) });
    await tick(new Date(Date.now() + 2 * MINUTE));
    expect((await open(id)).task.status).toBe("queued");
  });
});

describe("tasks that nothing moves any more", () => {
  it("are ended with a reason", async () => {
    const cases = [["pending", { createdAt: ago(25 * HOUR) }, "NOT_STARTED"], ["running", { updatedAt: ago(25 * HOUR) }, "RUNNER_LOST"], ["paused", { updatedAt: ago(73 * HOUR) }, "WAITED_TOO_LONG"]];
    for (const [status, times, code] of cases) {
      const { id } = await newTask();
      await change(id, { status, ...times });
      expect((await open(id)).task, status).toMatchObject({ status: "failed", error: { code } });
    }
    const { id } = await newTask();
    await change(id, { status: "paused", updatedAt: ago(25 * HOUR) });
    expect((await open(id)).task.status).toBe("paused");
  });

  it("are looked up in the engine: sent again if they never started, ended if they did", async () => {
    const waiting = await newTask();
    const working = await newTask();
    await change(waiting.id, { updatedAt: ago(4 * MINUTE) });
    await change(working.id, { updatedAt: ago(4 * MINUTE), status: "running", lastSeq: 5 });
    engine.mockImplementation(async (url, init) => (init.method === "GET"
      ? Response.json({ detail: { code: "UNKNOWN_TASK" } }, { status: 404 }) : Response.json({ ok: true }, { status: 202 })));
    await tick();
    expect((await open(waiting.id)).task.status).toBe("queued");
    expect(engine.mock.calls.filter(([url, init]) => init.method === "POST" && url.pathname === "/v1/tasks")).toHaveLength(3);
    expect((await open(working.id)).task).toMatchObject({ status: "failed", error: { code: "RUNNER_LOST" } });
  });

  it("are left alone while the engine knows them or is away", async () => {
    const { id } = await newTask();
    await change(id, { updatedAt: ago(4 * MINUTE), status: "running", lastSeq: 5 });
    await tick();
    engine.mockRejectedValue(new Error("down"));
    await change(id, { checkedAt: null });
    await tick();
    expect((await open(id)).task.status).toBe("running");
  });
});

describe("errors", () => {
  it("are { error, message } without internals", async () => {
    const broken = (error) => call(route(() => { throw error; }, { auth: false }));
    const internal = await broken(new Error("password=hunter2 at db.js:12"));
    expect(internal.status).toBe(500);
    expect(internal.json).toEqual({ error: "INTERNAL", message: expect.any(String) });
    expect(JSON.stringify(internal.json)).not.toMatch(/hunter2|db\.js/);
    expect(await broken(new DatabaseUnavailable("x"))).toMatchObject({ status: 503, json: { error: "DATABASE_UNAVAILABLE", message: expect.stringContaining("database") } });
  });

  it("come soon when the database hangs", async () => {
    await expect(soon(new Promise(() => {}), 20)).rejects.toBeInstanceOf(DatabaseUnavailable);
    vi.spyOn(Task, "countDocuments").mockRejectedValue(new DatabaseUnavailable("x"));
    expect(await call(health)).toMatchObject({ status: 503, json: { status: "down", parts: { api: { status: "ok" }, database: { status: "down" } } } });
    vi.restoreAllMocks();
    expect((await call(list)).status).toBe(200);
    await settled();
  });
});
