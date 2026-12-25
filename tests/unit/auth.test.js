import { describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as register } from "@/app/api/auth/register/route";
import { DELETE as deleteMemory } from "@/app/api/user/memories/[id]/route";
import { GET as listMemories, POST as addMemory } from "@/app/api/user/memories/route";
import { POST as changePassword } from "@/app/api/user/password/route";
import { GET as me, PATCH as patchMe } from "@/app/api/user/route";
import { Session, User } from "@/models";
import { call, signUp } from "../helpers";

const credentials = { email: "pilot@example.com", password: "correct-horse-1" };

describe("authentication", () => {
  it("registers, stores only hashes, and opens a session", async () => {
    const user = await signUp();
    expect(user).toMatchObject({ email: "pilot@example.com", preferences: { approvalMode: "consequential", maxSteps: 30 } });
    expect(JSON.stringify(user)).not.toContain("scrypt");

    const stored = await User.findOne().select("+passwordHash").lean();
    expect(stored.passwordHash).toMatch(/^scrypt\$32768\$8\$3\$/);
    const [token] = globalThis.cookieJar.values();
    expect((await Session.findOne().lean()).tokenHash).not.toBe(token);
    expect((await call(me)).data.email).toBe("pilot@example.com");
  });

  it("rejects duplicate emails case-insensitively", async () => {
    await signUp();
    const res = await call(register, { method: "POST", body: { ...credentials, name: "X", email: "PILOT@example.com" } });
    expect(res).toMatchObject({ status: 409, error: { code: "EMAIL_TAKEN" } });
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await signUp();
    const wrong = await call(login, { method: "POST", body: { ...credentials, password: "nope" } });
    const unknown = await call(login, { method: "POST", body: { ...credentials, email: "ghost@example.com" } });
    expect(wrong.status).toBe(401);
    expect(wrong.error).toEqual(unknown.error);
  });

  it("logs out server-side, so a copied cookie stops working", async () => {
    await signUp();
    const copied = [...globalThis.cookieJar];
    await call(logout, { method: "POST" });
    copied.forEach(([k, v]) => globalThis.cookieJar.set(k, v));
    expect((await call(me)).status).toBe(401);
  });

  it("rejects cross-origin and origin-less writes", async () => {
    await signUp();
    for (const origin of ["https://evil.example", "null", ""]) {
      const res = await call(patchMe, { method: "PATCH", body: { name: "Hacked" }, headers: { origin } });
      expect(res.error.code).toBe("BAD_ORIGIN");
    }
  });

  it("limits login attempts without locking the owner out", async () => {
    await signUp();
    let res;
    for (let i = 0; i < 11; i++) {
      res = await call(login, { method: "POST", body: { ...credentials, password: "nope" }, headers: { "x-real-ip": "10.0.0.1" } });
    }
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await call(login, { method: "POST", body: credentials, headers: { "x-real-ip": "10.0.0.2" } })).status).toBe(200);
  });

  it("changing the password revokes other sessions", async () => {
    await signUp();
    const other = [...globalThis.cookieJar];
    const res = await call(changePassword, { method: "POST", body: { currentPassword: credentials.password, newPassword: "brand-new-pass-2" } });
    expect(res.status).toBe(200);
    expect((await call(me)).status).toBe(200);
    other.forEach(([k, v]) => globalThis.cookieJar.set(k, v));
    expect((await call(me)).status).toBe(401);
  });
});

describe("profile", () => {
  it("normalises domains and leaves unspecified preferences alone", async () => {
    await signUp();
    const res = await call(patchMe, { method: "PATCH", body: { preferences: { blockedDomains: ["https://Bad.com/x", "*.bad.com"] } } });
    expect(res.data.preferences).toMatchObject({ blockedDomains: ["bad.com"], maxSteps: 30 });
    expect((await call(patchMe, { method: "PATCH", body: { preferences: { allowedDomains: ["not a domain"] } } })).status).toBe(400);
  });

  it("keeps notes private to their owner", async () => {
    await signUp();
    const note = (await call(addMemory, { method: "POST", body: { content: "Prefer metric units" } })).data;
    await signUp("other@example.com");
    expect((await call(listMemories)).data).toEqual([]);
    expect((await call(deleteMemory, { method: "DELETE", params: { id: note.id } })).status).toBe(404);
  });
});
