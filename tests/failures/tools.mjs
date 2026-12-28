import { execFile } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";
import mongoose from "mongoose";
import { Session, User } from "../../models/index.js";
import { AUTH_SECRET, CONTROL, MONGODB_URI, WEB } from "./env.mjs";

export const OUT = "test-results/failures";
mkdirSync(OUT, { recursive: true });
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));
export const docker = async (...args) => (await promisify(execFile)("docker", args)).stdout.trim();
export const control = async (path = "/") => (await fetch(CONTROL + path)).json();
export const connect = () => mongoose.connect(MONGODB_URI, { autoIndex: false });

export async function until(what, check, ms = 60_000, every = 500) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const value = await check().catch(() => null);
    if (value) return { value, seconds: (Date.now() - start) / 1000 };
    await pause(every);
  }
  return { value: null, seconds: ms / 1000, what };
}

let browser;
export const closeBrowser = () => browser?.close();

/** A signed-in user with an own address, page and API client. */
export async function person(preferences = {}) {
  const user = await User.create({ name: "Test Pilot", email: `pilot-${randomUUID().slice(0, 8)}@example.com`, emailVerifiedAt: new Date(), passwordHash: "x", preferences });
  const token = randomBytes(32).toString("base64url");
  await Session.create({ user: user._id, tokenHash: createHmac("sha256", AUTH_SECRET).update(token).digest("hex"), expiresAt: new Date(Date.now() + 86_400_000) });
  const ip = `10.${randomBytes(3).join(".")}`;
  /** Status, body and seconds of an API call, as a browser would see them. */
  const api = async (path, { method = "GET", body, timeout = 60_000 } = {}) => {
    const start = Date.now();
    const seconds = () => Number(((Date.now() - start) / 1000).toFixed(1));
    try {
      const response = await fetch(`${WEB}/api${path}`, {
        method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeout),
        headers: { cookie: `wp_session=${token}`, origin: WEB, "content-type": "application/json", "x-real-ip": ip },
      });
      const text = await response.text();
      let json;
      try { json = JSON.parse(text); } catch { json = { notJson: text.slice(0, 200) }; }
      return { status: response.status, json, seconds: seconds() };
    } catch (error) {
      return { status: 0, json: { thrown: error.name }, seconds: seconds() };
    }
  };
  const start = (prompt, startUrl) => api("/tasks", { method: "POST", body: { prompt, startUrl } });
  const task = async (id) => (await api(`/tasks/${id}`)).json.data;
  const page = async () => {
    browser ??= await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-real-ip": ip } });
    await context.addCookies([{ name: "wp_session", value: token, url: WEB, httpOnly: true, sameSite: "Lax" }]);
    const tab = await context.newPage();
    await tab.route("**/_vercel/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
    return tab;
  };
  return { id: user._id, email: user.email, api, start, task, page };
}

/** What a person can read on the page now, plus a picture. */
export async function see(tab, name) {
  await tab.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {});
  const main = tab.locator("main");
  const text = ((await main.count()) ? await main.first().innerText() : await tab.locator("body").innerText()).replace(/\s+/g, " ").trim();
  const alerts = (await tab.getByRole("alert").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
  const buttons = (await tab.locator("main button:visible, main a:visible").allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  const toasts = await tab.locator("[data-sonner-toast]").allInnerTexts();
  return { alerts, toasts, buttons: buttons.slice(0, 10), text: text.slice(0, 900) };
}
