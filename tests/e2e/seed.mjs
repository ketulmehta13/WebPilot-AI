import { createHmac, randomBytes, randomUUID, scryptSync } from "node:crypto";
import mongoose from "mongoose";
import { AgentExecution, ApprovalRequest, BrowserSession, Screenshot, Session, Task, TaskEvent, TaskResult, UsageRecord, User, Workflow } from "../../models/index.js";
import { AUTH_SECRET, MONGODB_URI } from "./env.mjs";

export const PASSWORD = "correct-horse-1";
const HOUR = 3_600_000;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let hash;
function passwordHash() {
  if (!hash) {
    const [N, r, p] = [2 ** 15, 8, 3];
    const salt = randomBytes(16);
    hash = `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${scryptSync(PASSWORD, salt, 64, { N, r, p, maxmem: 2 ** 26 }).toString("base64")}`;
  }
  return hash;
}

export async function connect() {
  if (mongoose.connection.readyState === 0) await mongoose.connect(MONGODB_URI, { autoIndex: false });
}

/** A signed-in user of their own for each test, so tests can run at the same time. */
export async function seedUser(kind) {
  await connect();
  const user = await User.create({ name: "Test Pilot", email: `pilot-${randomUUID().slice(0, 8)}@example.com`, emailVerifiedAt: new Date(), passwordHash: passwordHash() });
  const token = randomBytes(32).toString("base64url");
  await Session.create({ user: user._id, tokenHash: createHmac("sha256", AUTH_SECRET).update(token).digest("hex"), userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537", expiresAt: new Date(Date.now() + 24 * HOUR) });
  const seeded = { id: String(user._id), email: user.email, token };
  return kind === "full" ? { ...seeded, ...(await seedTasks(user._id)) } : seeded;
}

/** 26 tasks: 1 running, 1 waiting for approval, 18 completed, 4 failed, 2 cancelled. Newest first: completed 1, failed 1, cancelled 1, completed 2 … */
export const TOTALS = { tasks: 26, completed: 18, failed: 4, cancelled: 2, success: "82%", tokens: "39.6K", tokensExact: 39_600, avg: "1 min 5 s" };
async function seedTasks(user) {
  const now = Date.now();
  const policy = { approvalMode: "consequential" };
  const finished = Array.from({ length: 24 }, (_, i) => {
    const status = [1, 6, 11, 16].includes(i) ? "failed" : [2, 12].includes(i) ? "cancelled" : "completed";
    const at = new Date(now - (i + 1) * 30 * HOUR * (i < 22 ? 0.9 : 0.8));
    const title = { completed: "Compare bike prices", failed: "Collect museum hours", cancelled: "Look up train times" }[status];
    return { _id: new mongoose.Types.ObjectId(), user, title: `${title} ${i + 1}`, prompt: `${title} ${i + 1}`, status, policy, progress: status === "completed" ? 100 : 40,
      currentUrl: "https://shop.example.com/bikes", createdAt: at, updatedAt: at, startedAt: at, finishedAt: new Date(+at + 65_000), lastSeq: 9, dispatchedAt: at,
      ...(status === "failed" && { error: { code: "SITE", message: "The site did not answer." } }) };
  });
  const active = (title, status, ago) => ({ _id: new mongoose.Types.ObjectId(), user, title, prompt: title, status, policy, progress: 35, currentUrl: "https://shop.example.com/cart", currentAgent: "navigator", currentAction: "Reading the page",
    createdAt: new Date(now - ago), updatedAt: new Date(now - ago), startedAt: new Date(now - ago), dispatchedAt: new Date(now - ago), lastSeq: 9 });
  const running = active("Watch the price of the Alpha bike", "running", 60_000);
  const waiting = active("Order the cheapest bike", "awaiting_approval", 120_000);
  const all = [running, waiting, ...finished];
  await Task.collection.insertMany(all.map((t) => new Task(t).toObject()));
  const done = finished[0];
  const shown = [running, waiting, ...finished.slice(0, 3)];
  const shots = shown.map((t) => ({ _id: new mongoose.Types.ObjectId(), user, task: t._id, seq: 1, mime: "image/png", data: PNG }));
  await Promise.all([
    Screenshot.insertMany(shots),
    BrowserSession.insertMany(shown.map((t, i) => ({ user, task: t._id, sessionId: randomUUID(), status: i < 2 ? "active" : "closed", currentUrl: t.currentUrl, pageTitle: "All bikes", lastScreenshot: shots[i]._id, startedAt: t.startedAt }))),
    ApprovalRequest.create({ user, task: waiting._id, approvalId: randomUUID(), action: "click", description: "Place the order", reason: "Buying needs your approval.", url: "https://shop.example.com/cart", expiresAt: new Date(now + 9 * HOUR) }),
    UsageRecord.collection.insertMany(finished.filter((t) => t.status !== "cancelled").map((t) => ({ user, task: t._id, provider: "scripted", model: "scripted", inputTokens: 1500, outputTokens: 300, steps: 5, durationMs: 65_000, createdAt: t.createdAt, updatedAt: t.createdAt }))),
    AgentExecution.insertMany(["planner", "navigator", "executor", "reporter"].map((agent) => ({ user, task: done._id, executionId: randomUUID(), agent, status: "succeeded", inputTokens: 100, outputTokens: 20, durationMs: 900, startedAt: done.startedAt }))),
    TaskResult.create({ user, task: done._id, report: "The shop lists **two bikes**.", columns: ["Name", "Price"], rows: [["Alpha", "499 EUR"], ["Beta", "899 EUR"]], sources: [{ url: "https://shop.example.com/bikes", title: "All bikes" }], verification: { status: "passed", summary: "Both prices match the page.", issues: [] } }),
    TaskEvent.insertMany([["status", "Started"], ["action", "Opened the list of bikes"], ["action", "Copied the prices"], ["status", "Completed"]].map(([type, message], i) => ({ user, task: done._id, seq: i + 1, type, message, payload: type === "action" ? { outcome: "ok" } : { status: message === "Started" ? "running" : "completed" }, at: new Date(+done.startedAt + i * 10_000) }))),
    Workflow.insertMany(["Price check", "Morning headlines", "Opening hours"].map((name, i) => ({ user, name, description: "", promptTemplate: `${name} for {{product}}`, variables: [{ name: "product", label: "Product", defaultValue: "" }], runCount: i, lastRunAt: i ? new Date(now - i * 24 * HOUR) : null }))),
  ]);
  return { running: String(running._id), waiting: String(waiting._id), done: String(done._id), failed: String(finished[1]._id) };
}
