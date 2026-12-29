import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { hashToken, secureCookies } from "@/lib/auth";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logError } from "@/lib/log";
import { countUp, countsOf } from "@/lib/rate-limit";
import { clientIp } from "@/lib/route";
import { isTemplate } from "@/lib/templates";

/*
 * Runs on WebPilot's own AI key are a free demo: a few per visitor and day, with few steps.
 * A visitor is recognised by account, by a cookie and by internet address; whichever is used up first counts.
 */
const DAY = 86_400;
const COOKIE = "wp_visitor";
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const list = (text) => text.toLowerCase().split(/[\s,]+/).filter(Boolean);
export const inDemo = (user) => env().DEMO_MODE !== "off" && !list(env().OWNER_EMAILS).includes(user.email);

const turnstile = () => {
  const { TURNSTILE_SITE_KEY: siteKey, TURNSTILE_SECRET_KEY: secret } = env();
  return siteKey && secret ? { siteKey, secret } : null;
};

/** Who asks for a run. Addresses and cookies are only kept as keyed hashes, for a day. */
export async function visitorOf(request) {
  const jar = await cookies();
  let cookie = jar.get(COOKIE)?.value;
  if (!cookie) {
    cookie = randomBytes(24).toString("base64url");
    jar.set(COOKIE, cookie, { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/", maxAge: 365 * DAY });
  }
  return { ip: clientIp(request), cookie, proof: request.headers.get("x-turnstile-token") };
}

const limits = () => ({ limit: env().DEMO_RUNS_PER_DAY, windowSeconds: DAY });
const bucketsOf = (user, visitor) => [
  ["demo-user", String(user._id)],
  ...(visitor ? [["demo-cookie", hashToken(visitor.cookie)], ["demo-ip", hashToken(visitor.ip)]] : []), // a schedule has no visitor
];

async function checkHuman({ ip, proof }) {
  const keys = turnstile();
  if (!keys) return;
  const refuse = (message) => new AppError(403, "NOT_VERIFIED", message);
  if (!proof || proof.length > 2048) throw refuse("The check for robots did not load. Turn off your ad blocker for this site and try again.");
  let answer;
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST", body: new URLSearchParams({ secret: keys.secret, response: proof, ...(ip !== "unknown" && !ip.endsWith("::/64") && { remoteip: ip }) }), signal: AbortSignal.timeout(8_000),
    });
    answer = await response.json();
  } catch (error) {
    logError("[turnstile]", error.name);
    throw new AppError(503, "CHECK_UNAVAILABLE", "The check for robots is not answering right now. Try again in a minute.");
  }
  if (answer.success && (!answer.action || answer.action === "start-task")) return;
  logError("[turnstile]", "refused:", (answer["error-codes"] ?? []).join(", "));
  throw refuse("The check for robots did not succeed. Reload the page and try again.");
}

const inHours = (resetsAt) => {
  const hours = Math.ceil((resetsAt - Date.now()) / 3_600_000);
  return hours > 1 ? `in ${hours} hours` : "within an hour";
};

/** Counts one run, or refuses it. Returns a function that gives the run back if the task is not created after all. */
export async function takeDemoRun(user, task, visitor) {
  if (!inDemo(user)) return async () => {};
  if (env().DEMO_MODE === "templates" && !isTemplate(task)) {
    throw new AppError(403, "DEMO_TEMPLATES_ONLY", "The free demo only runs the ready-made examples. Choose one of them without changing it.");
  }
  if (visitor) await checkHuman(visitor);
  const taken = [];
  const giveBack = () => Promise.all(taken.map((slot) => slot.giveBack())).then(() => {});
  for (const [bucket, subject] of bucketsOf(user, visitor)) {
    const slot = await countUp(bucket, subject, limits());
    taken.push(slot);
    if (slot.count <= limits().limit) continue;
    await giveBack();
    const whose = bucket === "demo-ip" ? `Today's ${limits().limit} free runs for your internet connection are used up.` : `You have used your ${limits().limit} free runs for today.`;
    throw new AppError(429, "DEMO_LIMIT", `${whose} You get new ones ${inHours(slot.resetsAt)}.`, { retryAfter: Math.ceil((slot.resetsAt - Date.now()) / 1000) });
  }
  return giveBack;
}

/** Few steps are enough for the demo, and keep one visitor from using up the AI limit for everybody. */
export const demoSteps = (user, wanted) => (inDemo(user) ? Math.min(wanted, env().DEMO_MAX_STEPS) : wanted);

/** What the start buttons need to know. */
export async function demoStatus(user, request) {
  if (!inDemo(user)) return { active: false };
  const { limit, windowSeconds } = limits();
  const { counts, resetsAt } = await countsOf(bucketsOf(user, await visitorOf(request)), windowSeconds);
  return { active: true, templatesOnly: env().DEMO_MODE === "templates", limit, left: Math.max(0, limit - Math.max(...counts)), resetsAt, siteKey: turnstile()?.siteKey ?? null };
}
