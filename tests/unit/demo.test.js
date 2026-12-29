import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as demo } from "@/app/api/demo/route";
import { POST as rerun } from "@/app/api/tasks/[id]/rerun/route";
import { POST as create } from "@/app/api/tasks/route";
import { POST as run } from "@/app/api/workflows/[id]/run/route";
import { POST as createWorkflow } from "@/app/api/workflows/route";
import { RateLimit, Task, User } from "@/models";
import { runWorkflow } from "@/services/workflow.service";
import { TEMPLATES } from "@/lib/templates";
import { call, settled, signUp } from "../helpers";

// The settings are read once per process, so this file changes the result instead of process.env.
const settings = vi.hoisted(() => ({ DEMO_MODE: "limited", DEMO_RUNS_PER_DAY: 3, DEMO_MAX_STEPS: 15, OWNER_EMAILS: "Owner@example.com, second-owner@example.com", MAX_ACTIVE_TASKS_PER_USER: 50 }));
vi.mock("@/lib/env", async (original) => {
  const { env } = await original();
  return { env: () => ({ ...env(), ...settings }) };
});

const VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const PROMPT = "Find the opening hours of the city library";
let verify; // stands in for Cloudflare
beforeEach(() => {
  Object.assign(settings, { DEMO_MODE: "limited", TURNSTILE_SITE_KEY: undefined, TURNSTILE_SECRET_KEY: undefined, MAX_ACTIVE_TASKS_PER_USER: 50 });
  verify = vi.fn(async () => Response.json({ success: true, action: "start-task" }));
  vi.stubGlobal("fetch", async (url, init) => (String(url) === VERIFY ? verify(init) : Response.json({ ok: true }, { status: 202 })));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { await settled(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const start = ({ ip = "203.0.113.7", body, headers } = {}) => call(create, { method: "POST", headers: { "x-real-ip": ip, ...headers }, body: { prompt: PROMPT, ...body } });
const left = async (ip = "203.0.113.7") => (await call(demo, { headers: { "x-real-ip": ip } })).data.left;

describe("free runs", () => {
  it("allows three a day per account, with few steps, and says when there are new ones", async () => {
    await signUp();
    expect((await call(demo)).data).toMatchObject({ active: true, left: 3, limit: 3, siteKey: null, templatesOnly: false });
    for (let i = 0; i < 3; i++) expect((await start({ ip: `198.51.100.${i}` })).data.policy.maxSteps).toBe(15);
    globalThis.cookieJar.delete("wp_visitor");
    const refused = await start({ ip: "198.51.100.9" });
    expect([refused.status, refused.error.code]).toEqual([429, "DEMO_LIMIT"]);
    expect(refused.error.message).toMatch(/used your 3 free runs for today.*(in \d+ hours|within an hour)/);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await Task.countDocuments()).toBe(3);
    expect(await left()).toBe(0);
  });

  it("cannot be extended with new accounts, by address or by cookie", async () => {
    await signUp();
    for (let i = 0; i < 3; i++) await start();
    const visitor = globalThis.cookieJar.get("wp_visitor");

    await signUp("second@example.com"); // a new account without the cookie, from the same address
    const sameAddress = await start();
    expect(sameAddress.error.message).toContain("for your internet connection");

    await signUp("third@example.com"); // the same browser from another address
    globalThis.cookieJar.set("wp_visitor", visitor);
    expect((await start({ ip: "198.51.100.1" })).error.code).toBe("DEMO_LIMIT");

    await signUp("fourth@example.com"); // someone else
    expect((await start({ ip: "198.51.100.1" })).status).toBe(201); // and the refused try did not cost this address a run
    expect(await left("198.51.100.1")).toBe(2);
  });

  it("stores no address or cookie in readable form", async () => {
    await signUp();
    await start();
    const ids = (await RateLimit.find({ _id: /^demo-/ }).lean()).map((d) => d._id).join();
    expect(ids.match(/demo-/g)).toHaveLength(3);
    expect(ids).not.toContain("203.0.113.7");
    expect(ids).not.toContain(globalThis.cookieJar.get("wp_visitor"));
  });

  it("counts running again and workflows, but not a repeated or refused request", async () => {
    await signUp();
    const headers = { "x-real-ip": "203.0.113.7", "idempotency-key": "same-key-123" };
    const [{ data: task }] = await Promise.all([start({ headers }), start({ headers }), start({ headers })]);
    expect(await left()).toBe(2);
    settings.MAX_ACTIVE_TASKS_PER_USER = 1;
    expect((await start()).error.code).toBe("TOO_MANY_ACTIVE");
    expect(await left()).toBe(2);
    settings.MAX_ACTIVE_TASKS_PER_USER = 50;
    expect((await call(rerun, { method: "POST", params: { id: task.id }, headers: { "x-real-ip": "203.0.113.7" } })).status).toBe(201);
    const { data: workflow } = await call(createWorkflow, { method: "POST", body: { name: "Hours", promptTemplate: PROMPT } });
    expect((await call(run, { method: "POST", params: { id: workflow.id }, body: { variables: {} }, headers: { "x-real-ip": "203.0.113.7" } })).status).toBe(201);
    expect(await left()).toBe(0);
  });

  it("counts a scheduled run for the account only, without a bot check", async () => {
    Object.assign(settings, { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" });
    await signUp();
    const user = await User.findOne().lean();
    const { data: workflow } = await call(createWorkflow, { method: "POST", body: { name: "Hours", promptTemplate: PROMPT } });
    await runWorkflow(user, workflow.id, { variables: {} }, undefined, { scheduled: true });
    expect(verify).not.toHaveBeenCalled();
    expect((await RateLimit.find({ _id: /^demo-/ }).lean()).map((d) => d._id.split(":")[0])).toEqual(["demo-user"]);
  });

  it("does not limit the owner", async () => {
    await signUp("owner@example.com");
    expect((await call(demo)).data).toEqual({ active: false });
    for (let i = 0; i < 4; i++) expect((await start()).data.policy.maxSteps).toBe(30);
  });

  it("only runs the ready-made tasks in the strict mode", async () => {
    settings.DEMO_MODE = "templates";
    await signUp();
    const refused = await start();
    expect([refused.status, refused.error.code]).toEqual([403, "DEMO_TEMPLATES_ONLY"]);
    expect(await left()).toBe(3);
    for (const { prompt, startUrl } of TEMPLATES) expect((await start({ body: { prompt, startUrl } })).status, prompt).toBe(201);
    expect((await call(demo)).data.templatesOnly).toBe(true);
  });
});

describe("bot check", () => {
  beforeEach(async () => {
    Object.assign(settings, { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" });
    await signUp();
  });
  const proven = () => start({ headers: { "x-turnstile-token": "a-token" } });

  it("lets a person through and gives the browser only the public key", async () => {
    expect((await proven()).status).toBe(201);
    expect(Object.fromEntries(verify.mock.calls[0][0].body)).toEqual({ secret: "secret", response: "a-token", remoteip: "203.0.113.7" });
    const { json, data } = await call(demo);
    expect(data.siteKey).toBe("site");
    expect(JSON.stringify(json)).not.toContain("secret");
  });

  it("refuses a missing, wrong or borrowed proof, and an unreachable check, without using up a run", async () => {
    expect((await start()).error.code).toBe("NOT_VERIFIED");
    expect(verify).not.toHaveBeenCalled();
    verify.mockResolvedValueOnce(Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }));
    expect((await proven()).status).toBe(403);
    verify.mockResolvedValueOnce(Response.json({ success: true, action: "other-form" }));
    expect((await proven()).status).toBe(403);
    verify.mockRejectedValueOnce(new Error("offline"));
    const unreachable = await proven();
    expect([unreachable.status, unreachable.error.code]).toEqual([503, "CHECK_UNAVAILABLE"]);
    expect(await Task.countDocuments()).toBe(0);
    expect(await left()).toBe(3);
  });
});
