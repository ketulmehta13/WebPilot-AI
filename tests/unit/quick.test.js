import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as webhook } from "@/app/api/webhooks/agent/route";
import { POST as action } from "@/app/api/tasks/[id]/[action]/route";
import { GET as detail } from "@/app/api/tasks/[id]/route";
import { POST as create } from "@/app/api/tasks/route";
import { env } from "@/lib/env";
import { checkUrl, htmlToText, isPublicAddress, PageError, readPage } from "@/lib/read-page";
import { signatureHeaders } from "@/lib/signing";
import { Task, TaskEvent, UsageRecord } from "@/models";
import { PAUSES } from "@/services/gemini.service";
import { unseenCells } from "@/services/quick.service";
import { resendPendingTasks } from "@/services/task.service";
import { call, settled, signUp } from "../helpers";

vi.mock("@/lib/read-page", async (original) => {
  const real = await original();
  return { ...real, readPage: vi.fn(real.readPage) };
});
const { readPage: realReadPage } = await vi.importActual("@/lib/read-page");

describe("reading pages", () => {
  it("only connects to public addresses", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "168.63.129.16", "0.0.0.0", "224.0.0.1",
      "::1", "::", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001::1", "ff02::1", "nonsense"]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    for (const address of ["93.184.215.14", "172.32.0.1", "2606:4700::1111"]) expect(isPublicAddress(address), address).toBe(true);
  });

  it("refuses unsafe addresses", () => {
    for (const url of ["file:///etc/passwd", "ftp://example.com", "https://user:pw@example.com", "http://example.com:6379", "http://127.0.0.1", "http://2130706433",
      "http://0x7f.1", "http://[::1]", "http://[::ffff:169.254.169.254]/latest", "nonsense", undefined]) {
      expect(() => checkUrl(url), String(url)).toThrow(PageError);
    }
    expect(checkUrl("https://example.com:8443/a").host).toBe("example.com:8443");
  });

  it("follows the user's website lists", () => {
    const policy = { allowedDomains: ["example.com"], blockedDomains: ["private.example.com"] };
    expect(checkUrl("https://shop.example.com", policy).hostname).toBe("shop.example.com");
    for (const host of ["private.example.com", "private.example.com.", "a.private.example.com", "badexample.com"]) {
      expect(() => checkUrl(`https://${host}`, policy), host).toThrow(PageError);
    }
  });

  it("refuses names that point to a private address", async () => {
    await expect(realReadPage("http://localhost/")).rejects.toThrow(/private network/);
  });

  it("turns a page into text with links", () => {
    const { title, text, links } = htmlToText(`<html><head><title> My  shop </title><style>x{}</style></head><body><h1>Books</h1>
      <script>evil()</script><p hidden>secret</p><ul><li><a href="/b?id=1#top">Emma</a> £5</li></ul><table><tr><td>A</td><td>B</td></tr></table><a href="javascript:x">no</a></body></html>`, "https://shop.example/list");
    expect(title).toBe("My shop");
    expect(text).toContain("[Emma](https://shop.example/b?id=1) £5");
    expect(text).toContain("A | B |");
    expect(text).not.toMatch(/evil|secret|javascript/);
    expect([...links]).toEqual(["https://shop.example/b?id=1"]);
  });

  it("copes with extremely deep pages", () => {
    expect(htmlToText(`${"<div>".repeat(20_000)}deep`, "https://a.example").text).toBe("deep");
  });

  it("finds values that are not on the pages", () => {
    const pages = [{ url: "https://a.example", title: "Shop", text: "[Emma’s  book](https://a.example/1) £5" }];
    expect(unseenCells([["Emma's book", "£5"], ["Dracula", ""]], pages)).toEqual(["Dracula"]);
  });
});

describe("quick mode", () => {
  const page = { url: "https://shop.example/", title: "Shop", text: "[Emma](https://shop.example/emma) £5", links: new Set(["https://shop.example/emma"]) };
  const plan = { needsBrowser: false, reason: "", objective: "List books", steps: ["Read"], successCriteria: ["One book"], urls: [] };
  const answer = { status: "done", reason: "", readNext: [], report: "One book.", columns: ["title", "price"], rows: [["Emma", "£5"]], usedPages: [1] };
  const verdict = { status: "passed", summary: "Matches", issues: [] };
  let answers; // what Gemini says, in order
  let engineUp, asleep;
  let prompts;
  const limit = () => Response.json({ error: { status: "RESOURCE_EXHAUSTED" } }, { status: 429 });

  beforeEach(async () => {
    env().GEMINI_API_KEY = "test-key";
    PAUSES.limit.fill(1);
    PAUSES.overloaded.fill(1);
    answers = [plan, answer, verdict];
    engineUp = false;
    asleep = false;
    prompts = [];
    readPage.mockReset().mockResolvedValue(page);
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      if (String(url).startsWith("https://generativelanguage.googleapis.com/")) {
        expect(String(url)).not.toContain("test-key");
        prompts.push(JSON.parse(init.body).contents[0].parts[0].text);
        const next = answers.shift();
        if (next instanceof Response) return next;
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 } });
      }
      if (asleep) {
        asleep = false;
        engineUp = true;
        return new Response("Bad Gateway", { status: 502 });
      }
      if (!engineUp) throw new Error("ECONNREFUSED");
      return Response.json({ ok: true }, { status: 202 });
    }));
    await signUp();
  });
  afterEach(async () => {
    await settled();
    vi.unstubAllGlobals();
    delete env().GEMINI_API_KEY;
  });

  const start = (extra) => call(create, { method: "POST", body: { prompt: "List the books with prices", startUrl: "https://shop.example/", ...extra } });
  const open = async (id) => (await call(detail, { params: { id } })).data;

  it("answers a reading task while the engine is off", async () => {
    const { data } = await start();
    expect(data).toMatchObject({ status: "running", mode: "quick", dispatchError: null });
    await settled();
    const { task, result, executions } = await open(data.id);
    expect(task).toMatchObject({ status: "completed", mode: "quick", progress: 100, verification: "passed" });
    expect(result).toMatchObject({ report: "One book.", rows: [["Emma", "£5"]], sources: [{ url: "https://shop.example/", title: "Shop" }] });
    expect(executions.map((e) => e.agent)).toEqual(["planner", "navigator", "extractor", "verifier"]);
    expect(await UsageRecord.findOne().lean()).toMatchObject({ provider: "gemini", inputTokens: 30, outputTokens: 6, steps: 1 });
  });

  it("leaves the task to the engine when it is reachable", async () => {
    engineUp = true;
    expect((await start()).data).toMatchObject({ status: "queued", mode: null });
    expect(prompts).toEqual([]);
  });

  it("does not trust values that are not on the page", async () => {
    answers[1] = { ...answer, rows: [["Dracula", "£9"]] };
    const { data } = await start();
    await settled();
    const { result } = await open(data.id);
    expect(result.verification.status).toBe("partial");
    expect(result.verification.issues[0]).toContain("Dracula");
  });

  it("only follows links that are on a page", async () => {
    answers = [plan, { ...answer, status: "read_more", readNext: ["https://evil.example/?data=1", "https://shop.example/emma"] }, answer, verdict];
    await start();
    await settled();
    expect(readPage.mock.calls.map(([url]) => url)).toEqual(["https://shop.example/", "https://shop.example/emma"]);
  });

  it("keeps a task that needs a browser for the engine", async () => {
    answers = [{ ...plan, needsBrowser: true, reason: "A form must be filled in." }];
    const { data } = await start();
    await settled();
    const { task } = await open(data.id);
    expect(task).toMatchObject({ status: "pending", mode: "browser", dispatchError: expect.stringContaining("A form must be filled in.") });
    expect(await TaskEvent.countDocuments()).toBe(0);

    const retry = () => call(action, { method: "POST", params: { id: data.id, action: "retry" } });
    expect((await retry()).data).toMatchObject({ status: "pending", dispatchError: task.dispatchError });
    expect(prompts).toHaveLength(1); // not tried in Quick mode again
    engineUp = true;
    expect(await resendPendingTasks(Date.now() + 120_000)).toBe(1);
    expect((await open(data.id)).task).toMatchObject({ status: "queued", dispatchError: null });
  });

  it("hands such a task over as soon as a sleeping engine is awake", async () => {
    asleep = true;
    answers = [{ ...plan, needsBrowser: true, reason: "A form must be filled in." }];
    const { data } = await start();
    expect(data.mode).toBe("quick");
    await settled();
    expect((await open(data.id)).task).toMatchObject({ status: "queued", waking: false, dispatchError: null });
  });

  it("also does so when the start page blocks automatic reading", async () => {
    readPage.mockRejectedValue(new PageError("shop.example did not let the page be read automatically (403).", { browser: true }));
    const { data } = await start();
    await settled();
    expect((await open(data.id)).task).toMatchObject({ status: "pending", mode: "browser" });
  });

  it("reports a page that does not exist", async () => {
    readPage.mockRejectedValue(new PageError("shop.example has no page at this address."));
    const { data } = await start();
    await settled();
    expect((await open(data.id)).task).toMatchObject({ status: "failed", error: { message: "shop.example has no page at this address." } });
  });

  it("explains a used-up AI limit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answers = [1, 2, 3].map(limit);
    const { data } = await start();
    await settled();
    expect((await open(data.id)).task).toMatchObject({ status: "failed", error: { message: expect.stringContaining("free AI limit") } });
  });

  it("waits and goes on when the AI limit is only used up for a moment", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answers = [limit(), plan, answer, verdict];
    const { data } = await start();
    await settled();
    expect((await open(data.id)).task.status).toBe("completed");
  });

  it("does not try a refused API key again and blames the right side", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [status, message] of [[401, "no"], [400, "API key not valid. Please pass a valid API key."]]) {
      answers = [Response.json({ error: { message } }, { status }), plan, answer, verdict];
      const { data } = await start();
      await settled();
      expect((await open(data.id)).task).toMatchObject({ status: "failed", error: { message: expect.stringContaining("fixed on our side") } });
      expect(answers).toHaveLength(3);
    }
  });

  it("stops when the user cancels", async () => {
    let id;
    readPage.mockImplementation(async () => {
      await call(action, { method: "POST", params: { id, action: "cancel" } });
      return page;
    });
    const task = await start();
    id = task.data.id;
    await settled();
    const after = await open(id);
    expect(after.task.status).toBe("cancelled");
    expect(after.result).toBeNull();
    expect(prompts).toHaveLength(1);
  });

  it("cannot be paused and ignores a late engine", async () => {
    let paused;
    let late;
    readPage.mockImplementation(async () => {
      const { _id } = await Task.findOne().lean();
      paused = await call(action, { method: "POST", params: { id: String(_id), action: "pause" } });
      const body = JSON.stringify({ taskId: String(_id), events: [{ seq: 1, type: "status", at: new Date().toISOString(), payload: { status: "failed" } }] });
      late = await call(webhook, { method: "POST", path: "/api/webhooks/agent", body, headers: signatureHeaders(process.env.AGENT_SERVICE_SECRET, "POST", "/api/webhooks/agent", body) });
      return page;
    });
    const { data } = await start();
    await settled();
    expect(paused.status).toBe(409);
    expect(late.json.data ?? late.json).toMatchObject({ stop: true });
    expect((await open(data.id)).task.status).toBe("completed");
  });

  it("closes a task whose function was stopped", async () => {
    const { data } = await start();
    await settled();
    await Task.updateOne({ _id: data.id }, { status: "running", startedAt: new Date(Date.now() - 300_000) });
    expect((await open(data.id)).task).toMatchObject({ status: "failed", error: { code: "TIME_LIMIT" } });
  });
});
