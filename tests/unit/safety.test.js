import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as webhook } from "@/app/api/webhooks/agent/route";
import { GET as detail } from "@/app/api/tasks/[id]/route";
import { GET as list, POST as create } from "@/app/api/tasks/route";
import { GET as health } from "@/app/api/health/route";
import { blockedCategory } from "@/lib/blocked-sites";
import { logError, scrub, scrubLog } from "@/lib/log";
import { checkUrl, isPublicAddress } from "@/lib/read-page";
import { clientIp } from "@/lib/route";
import { signatureHeaders } from "@/lib/signing";
import { RateLimit, Task, TaskEvent } from "@/models";
import { call, signUp } from "../helpers";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// The same cases as in python-agent/tests/test_units.py.
const BLOCKED = {
  banking: ["www.chase.com", "netbanking.hdfcbank.com", "bank.sbi", "paypal.com", "any.bank", "my-bank.example", "PayPal.com."],
  government: ["irs.gov", "www.gov.uk", "incometax.gov.in", "army.mil", "service.gouv.fr", "uidai.gov.in"],
  health: ["www.nhs.uk", "practo.com", "city-hospital.example", "my.clinic"],
  adult: ["pornhub.com", "de.xhamster.com", "site.xxx"],
};
const OPEN = [
  "example.com", "news.ycombinator.com", "python.org", "github.com", "wikipedia.org", "bankrate.com", "worldbank.org", "burbank.example", "governance.example",
  "amazon.in", "bbc.co.uk", "sussex.ac.uk", "essex.ac.uk", "middlesex.edu", "scunthorpe.example", "booking.com", "healthyrecipes.example", "127.0.0.1", "localhost",
];

describe("sites that are never opened", () => {
  it("recognises banking, government, health and adult sites", () => {
    for (const [category, hosts] of Object.entries(BLOCKED)) {
      for (const host of hosts) {
        expect(blockedCategory(host), host).toBe(category);
        expect(() => checkUrl(`https://${host}`, { allowedDomains: [host.replace(/\.$/, "").toLowerCase()] }), host).toThrow(/does not open/);
      }
    }
    expect(OPEN.filter(blockedCategory)).toEqual([]);
  });

  it("refuses a task that starts there, next to the field", async () => {
    await signUp();
    const { status, error } = await call(create, { method: "POST", body: { prompt: "Show me my balance please", startUrl: "https://www.chase.com" } });
    expect(status).toBe(400);
    expect(error).toMatchObject({ code: "BLOCKED_SITE", fields: { startUrl: expect.stringContaining("www.chase.com is a banking or payment site") } });
    expect(await Task.countDocuments()).toBe(0);
  });
});

describe("internal addresses", () => {
  it("are refused in every way of writing them", () => {
    for (const address of ["10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "127.8.8.8", "169.254.169.254", "100.64.0.1", "0.0.0.0", "255.255.255.255",
      "::", "::1", "fc00::1", "fe80::1", "ff02::1", "::ffff:192.168.0.1", "64:ff9b::a00:1", "2002:a00:1::"]) expect(isPublicAddress(address), address).toBe(false);
    for (const url of ["http://169.254.169.254/latest/meta-data", "http://017700000001", "http://0x7f000001", "http://127.1", "http://[fd00::1]", "http://10.0.0.1:8080", "http://127.0.0.1."]) {
      expect(() => checkUrl(url), url).toThrow();
    }
  });
});

describe("secrets", () => {
  const google = `AIza${"x".repeat(35)}`;
  const CASES = [
    [`key ${google}`, google], ["Authorization: Bearer abc.def-123456", "abc.def"], ["Cookie: sid=12345; other=9", "12345"],
    ["mongodb+srv://user:hunter22@host/db", "hunter22"], ["GET /cb?token=abcdef&x=1", "abcdef"], ['{"password": "hunter22"}', "hunter22"],
    [`signed with ${process.env.AUTH_SECRET}`, process.env.AUTH_SECRET],
  ];

  it("never reach the log, also inside an error", () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [text, secret] of CASES) {
      expect(scrubLog(text), text).not.toContain(secret);
      logError("[test]", new Error(text), { nested: { text } });
      expect(JSON.stringify(written.mock.lastCall)).not.toContain(secret);
    }
  });

  it("leaves ordinary report text alone", () => {
    for (const text of ["Password: how to choose one", "Cookie: a sweet biscuit, 2 EUR", "Token price: 5 USD", "https://shop.example/a?page=2", "sk-learn-is-a-python-library"]) expect(scrub(text)).toBe(text);
  });

  it("are removed from what the engine reports before it is stored", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ok: true }, { status: 202 }));
    await signUp();
    const { data: task } = await call(create, { method: "POST", body: { prompt: "Find the opening hours of the city library" } });
    const body = JSON.stringify({ taskId: task.id, events: [
      { seq: 1, type: "status", at: new Date().toISOString(), payload: { status: "running" } },
      { seq: 2, type: "action", at: new Date().toISOString(), message: `Typed ${google}`, url: "https://shop.example/?session_id=abc123&page=2", payload: { action: "type", outcome: "ok", detail: `saw ${google}` } },
    ] });
    const path = "/api/webhooks/agent";
    expect((await call(webhook, { method: "POST", path, body, headers: signatureHeaders(process.env.AGENT_SERVICE_SECRET, "POST", path, body) })).status).toBe(200);
    const stored = JSON.stringify([await TaskEvent.find().lean(), await Task.find().lean()]);
    expect(stored).toContain("[hidden]");
    expect(stored).toContain("page=2");
    expect(stored).not.toContain(google);
    expect(stored).not.toContain("abc123");
    expect((await call(detail, { params: { id: task.id } })).status).toBe(200);
  });
});

describe("limits per internet address", () => {
  const from = (ip) => clientIp(new Request("http://x", { headers: { "x-real-ip": ip } }));

  it("treats one IPv6 connection as one address", () => {
    expect(from("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(from("2001:0db8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
    expect(from("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(from("::1")).toBe("0:0:0:0::/64");
    expect(from("203.0.113.7")).toBe("203.0.113.7");
    expect(from("::ffff:203.0.113.7")).toBe("::ffff:203.0.113.7");
  });

  it("holds across accounts and for the public health check", async () => {
    const headers = { "x-real-ip": "203.0.113.7" };
    await signUp();
    expect((await call(list, { headers })).status).toBe(200);
    expect((await call(health, { headers })).status).toBe(200);
    await RateLimit.updateMany({ _id: /^(address|health):203\.0\.113\.7:/ }, { count: 5000 });
    await signUp("second@example.com");
    const refused = await call(list, { headers });
    expect([refused.status, refused.error.code]).toEqual([429, "RATE_LIMITED"]);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await call(health, { headers })).status).toBe(429);
    expect((await call(list, { headers: { "x-real-ip": "203.0.113.8" } })).status).toBe(200);
  });
});
