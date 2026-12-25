import { randomInt } from "node:crypto";
import { expect, test as base } from "@playwright/test";
import { WEB } from "./env.mjs";
import { seedUser } from "./seed.mjs";

/**
 * `seed`: "full", "empty" or null for a signed-out visitor. `account` is the seeded user.
 * Every test fails on console errors, page errors and failed requests, except those listed in `allowed`.
 */
export const test = base.extend({
  seed: ["full", { option: true }],
  allowed: [[], { option: true }],
  // Each test comes from its own address, so the per-address limits of the app do not mix up tests.
  extraHTTPHeaders: async ({}, provide) => provide({ "x-real-ip": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` }),
  account: async ({ seed }, provide) => provide(seed ? await seedUser(seed) : null),
  context: async ({ context, account }, provide) => {
    if (account) await context.addCookies([{ name: "wp_session", value: account.token, url: WEB, httpOnly: true, sameSite: "Lax" }]);
    await provide(context);
  },
  page: async ({ page, allowed }, provide) => {
    const problems = [];
    page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
    page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
    await provide(page);
    expect(problems.filter((p) => !allowed.some((a) => p.includes(a)))).toEqual([]);
  },
});
export { expect };

/** Every page of the app. `path` may need the seeded account. `actions`: buttons and links that start a task, by label. */
export const PAGES = {
  landing: { path: () => "/", seed: null, h1: /destination/ },
  login: { path: () => "/login", seed: null, h1: "Sign in" },
  register: { path: () => "/register", seed: null, h1: "Create your account" },
  "forgot-password": { path: () => "/forgot-password", seed: null, h1: "Reset password" },
  "reset-password": { path: () => "/reset-password", seed: null, h1: "Choose a new password" },
  "verify-email": { path: () => "/verify-email", seed: null, h1: "Confirm your email" },
  "not-found": { path: () => "/no-such-page", seed: null, h1: "Page not found", allowed: ["404"] },
  overview: { path: () => "/dashboard", h1: "Overview", actions: { "Start task": 1 } },
  "overview-empty": { path: () => "/dashboard", seed: "empty", h1: "Overview", actions: { "Start task": 1 } },
  "new-task": { path: () => "/dashboard/command", h1: "What should be done?", actions: { "Start task": 1 } },
  browsers: { path: () => "/dashboard/browser", h1: "Browsers", actions: {} },
  "browsers-empty": { path: () => "/dashboard/browser", seed: "empty", h1: "Browsers", actions: { "Start your first task": 1 } },
  history: { path: () => "/dashboard/history", h1: "History", actions: {} },
  "history-empty": { path: () => "/dashboard/history", seed: "empty", h1: "History", actions: { "Start your first task": 1 } },
  "task-done": { path: (a) => `/dashboard/tasks/${a.done}`, h1: "Compare bike prices 1", actions: { "New task": 1, "Run again": 1 } },
  "task-running": { path: (a) => `/dashboard/tasks/${a.running}`, h1: "Watch the price of the Alpha bike", actions: {} },
  "task-approval": { path: (a) => `/dashboard/tasks/${a.waiting}`, h1: "Order the cheapest bike", actions: {} },
  workflows: { path: () => "/dashboard/workflows", h1: "Workflows", actions: { Run: 3 } },
  "workflows-empty": { path: () => "/dashboard/workflows", seed: "empty", h1: "Workflows", actions: {} },
  analytics: { path: () => "/dashboard/analytics", h1: "Analytics", actions: {} },
  "analytics-empty": { path: () => "/dashboard/analytics", seed: "empty", h1: "Analytics", actions: {} },
  settings: { path: () => "/dashboard/settings", h1: "Settings", actions: {} },
};

/** Opens a page and waits until its data is on screen. */
export async function open(page, name, account) {
  await page.goto(PAGES[name].path(account));
  await expect(page.getByRole("heading", { level: 1, name: PAGES[name].h1 })).toBeVisible();
  await expect(page.locator("main [aria-label=Loading], .skeleton")).toHaveCount(0);
}
