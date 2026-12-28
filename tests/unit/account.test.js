import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as forgot } from "@/app/api/auth/forgot-password/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as reset } from "@/app/api/auth/reset-password/route";
import { POST as verify } from "@/app/api/auth/verify-email/route";
import { GET as exportData } from "@/app/api/user/export/route";
import { DELETE as signOutOne } from "@/app/api/user/sessions/[id]/route";
import { DELETE as signOutOthers, GET as sessions } from "@/app/api/user/sessions/route";
import { DELETE as deleteAccount, GET as me } from "@/app/api/user/route";
import { POST as resend } from "@/app/api/user/verification/route";
import * as models from "@/models";
import { LINK_RETRIES } from "@/services/account.service";
import { call, settled, signUp } from "../helpers";

const { AuthToken, Task, TaskResult, User, UserMemory, Workflow } = models;
const EMAIL = "pilot@example.com";
const post = (handler, body) => call(handler, { method: "POST", body });
const tokenIn = (mail) => mail.text.match(/#([\w-]+)/)[1];

beforeEach(async () => {
  LINK_RETRIES.fill(1);
  await signUp(EMAIL);
  await settled();
});

describe("confirming an email address", () => {
  it("works once with the link from the registration email", async () => {
    const [mail] = globalThis.outbox;
    expect(mail.to).toBe(EMAIL);
    expect(mail.text).toContain("http://localhost:3000/verify-email#");
    expect((await call(me)).data.emailVerified).toBe(false);
    const token = tokenIn(mail);
    expect(JSON.stringify(await AuthToken.find().lean())).not.toContain(token);
    expect((await post(verify, { token })).status).toBe(200);
    expect((await call(me)).data.emailVerified).toBe(true);
    expect((await post(verify, { token })).error.code).toBe("BAD_LINK");
  });

  it("only accepts the newest link", async () => {
    await post(resend);
    await settled();
    const [first, second] = globalThis.outbox.map(tokenIn);
    expect((await post(verify, { token: first })).status).toBe(400);
    expect((await post(verify, { token: second })).status).toBe(200);
  });
});

describe("password reset", () => {
  const request = async (email = EMAIL) => {
    globalThis.outbox.length = 0;
    const response = await post(forgot, { email });
    await settled();
    return response;
  };

  it("answers the same for unknown addresses and sends nothing to them", async () => {
    const known = await request();
    expect(globalThis.outbox).toHaveLength(1);
    const unknown = await request("ghost@example.com");
    expect(globalThis.outbox).toHaveLength(0);
    expect([unknown.status, unknown.json]).toEqual([known.status, known.json]);
  });

  it("sets the password once and signs out every device", async () => {
    await request();
    const token = tokenIn(globalThis.outbox[0]);
    expect((await post(reset, { token, password: "short" })).status).toBe(400);
    expect((await post(reset, { token, password: "brand-new-pass-2" })).status).toBe(200);
    expect((await call(me)).status).toBe(401);
    expect((await post(reset, { token, password: "another-pass-33" })).error.code).toBe("BAD_LINK");
    expect((await post(login, { email: EMAIL, password: "correct-horse-1" })).status).toBe(401);
    expect((await post(login, { email: EMAIL, password: "brand-new-pass-2" })).data.emailVerified).toBe(true);
  });

  it("refuses expired links and links made for something else", async () => {
    const verifyToken = tokenIn(globalThis.outbox[0]);
    expect((await post(reset, { token: verifyToken, password: "brand-new-pass-2" })).status).toBe(400);
    await request();
    await AuthToken.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await post(reset, { token: tokenIn(globalThis.outbox[0]), password: "brand-new-pass-2" })).status).toBe(400);
  });

  it("tries again when the mail server hiccups, and says so while it stays down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sendMail } = globalThis;
    let failures = 2;
    globalThis.sendMail = async (mail) => {
      if (failures-- > 0) throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ESOCKET" });
      return sendMail(mail);
    };
    expect((await request()).status).toBe(200);
    expect(globalThis.outbox).toHaveLength(1);
    expect((await request()).status).toBe(200); // it works again, so the trouble is forgotten
    failures = 100;
    await request();
    expect(await request()).toMatchObject({ status: 503, error: { code: "EMAIL_UNAVAILABLE" } });
  });

  it("limits emails per address", async () => {
    for (let i = 0; i < 3; i++) expect((await request()).status).toBe(200);
    expect((await request()).status).toBe(429);
    expect(globalThis.outbox).toHaveLength(0);
  });
});

describe("signed-in devices", () => {
  const signIn = () => post(login, { email: EMAIL, password: "correct-horse-1" });

  it("lists devices and signs them out one by one or all at once", async () => {
    const phone = [...globalThis.cookieJar];
    await signIn();
    await signIn();
    const { data } = await call(sessions);
    expect(data.map((s) => s.current)).toEqual([true, false, false]);
    expect(JSON.stringify(data)).not.toContain("tokenHash");
    await call(signOutOne, { method: "DELETE", params: { id: data[1].id } });
    expect((await call(sessions)).data).toHaveLength(2);
    await call(signOutOthers, { method: "DELETE" });
    expect((await call(sessions)).data).toHaveLength(1);
    phone.forEach(([k, v]) => globalThis.cookieJar.set(k, v));
    expect((await call(me)).status).toBe(401);
  });

  it("cannot touch the devices of others", async () => {
    const mine = (await call(sessions)).data[0].id;
    await signUp("other@example.com");
    expect((await call(signOutOne, { method: "DELETE", params: { id: mine } })).status).toBe(404);
  });
});

describe("the user's data", () => {
  const fill = async (email) => {
    const user = await User.findOne({ email }).lean();
    const task = await Task.create({ user: user._id, title: `Task of ${email}`, prompt: "Look something up", status: "running" });
    const common = { user: user._id, task: task._id };
    await TaskResult.create({ ...common, report: `Report for ${email}`, verification: { status: "passed" } });
    await UserMemory.create({ user: user._id, content: `Note of ${email}` });
    await Workflow.create({ user: user._id, name: `Flow of ${email}`, promptTemplate: "Do the usual thing" });
    return { user, task };
  };

  it("is exported completely, without secrets or other people's data", async () => {
    await fill(EMAIL);
    await signUp("other@example.com");
    await fill("other@example.com");
    const response = await exportData(new Request("http://localhost:3000/api/user/export"), { params: Promise.resolve({}) });
    expect(response.headers.get("content-disposition")).toContain("attachment");
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({
      user: { email: "other@example.com" }, notes: [{ content: "Note of other@example.com" }], workflows: [{ name: "Flow of other@example.com" }],
      tasks: [{ title: "Task of other@example.com", result: { report: "Report for other@example.com" }, approvals: [] }],
    });
    expect(text).not.toMatch(/scrypt|tokenHash|pilot@example/);
  });

  it("is deleted with the account, and running tasks are stopped", async () => {
    const engine = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", engine);
    try {
      await fill(EMAIL);
      await signUp("other@example.com");
      const { user, task } = await fill("other@example.com");
      const remove = (password) => call(deleteAccount, { method: "DELETE", body: { password } });
      expect((await remove("wrong")).error.fields).toHaveProperty("password");
      expect(await User.countDocuments()).toBe(2);
      expect((await remove("correct-horse-1")).status).toBe(200);
      expect(engine.mock.lastCall[0].pathname).toBe(`/v1/tasks/${task._id}/cancel`);
      expect((await call(me)).status).toBe(401);
      expect(await User.findById(user._id)).toBeNull();
      for (const model of Object.values(models).filter((m) => m.schema.path("user"))) {
        expect(await model.countDocuments({ user: user._id }), model.modelName).toBe(0);
      }
      expect(await Task.countDocuments()).toBe(1); // the other user's
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
