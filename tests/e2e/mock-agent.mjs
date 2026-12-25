// Stands in for the Python engine: accepts tasks and reports events the way the engine does.
// "approval" in the task text asks for approval, "slow" keeps it running until it is cancelled.
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { AGENT_PORT, AGENT_SERVICE_SECRET, WEB } from "./env.mjs";

const PATH = "/api/webhooks/agent";
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const tasks = new Map();

async function send(task, ...events) {
  const body = JSON.stringify({ taskId: task.id, events: events.map((e) => ({ seq: ++task.seq, at: new Date().toISOString(), ...e })) });
  const time = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", AGENT_SERVICE_SECRET).update(`${time}.POST.${PATH}.${body}`).digest("hex");
  const response = await fetch(WEB + PATH, { method: "POST", body, headers: { "content-type": "application/json", "x-webpilot-timestamp": time, "x-webpilot-signature": signature } });
  if (!response.ok) console.error("[mock agent]", response.status, await response.text());
}
const status = (value) => ({ type: "status", message: value, payload: { status: value } });
const action = (message) => ({ type: "action", agent: "executor", message, url: "https://shop.example.com/bikes", progress: 50, payload: { action: "click", outcome: "ok" } });

async function run(task) {
  const sessionId = randomUUID();
  const executionId = randomUUID();
  await pause(300);
  await send(task, status("running"), { type: "session.started", payload: { sessionId } }, { type: "agent.started", agent: "planner", payload: { executionId } },
    { type: "plan", agent: "planner", message: "Plan ready", progress: 10, payload: { objective: "Compare bikes", steps: ["Open the shop", "Read the prices"], successCriteria: ["Every bike has a price"] } },
    { type: "agent.completed", agent: "planner", payload: { executionId, status: "succeeded", durationMs: 40, inputTokens: 10, outputTokens: 5, summary: "" } });
  await pause(500);
  await send(task, action("Open the list of bikes"), { type: "screenshot", url: "https://shop.example.com/bikes", payload: { sessionId, title: "All bikes", mime: "image/png", image: PIXEL } });
  if (task.prompt.includes("slow")) return;
  if (task.prompt.includes("approval")) {
    task.approvalId = randomUUID();
    await send(task, { type: "approval.requested", agent: "safety", message: "Approval needed", url: "https://shop.example.com/cart", payload: { approvalId: task.approvalId, action: "click", description: "Place the order", reason: "Buying needs your approval.", expiresAt: new Date(Date.now() + 3_600_000).toISOString() } }, status("awaiting_approval"));
    return;
  }
  await finish(task);
}

async function finish(task, note = "Read the prices") {
  await pause(300);
  await send(task, action(note), { type: "result", agent: "reporter", message: "Report ready", payload: {
    report: "The shop lists **two bikes**.", columns: ["Name", "Price"], rows: [["Alpha", "499 EUR"], ["Beta", "899 EUR"]],
    sources: [{ url: "https://shop.example.com/bikes", title: "All bikes" }], verification: { status: "passed", summary: "Both prices match the page.", issues: [] },
    usage: { provider: "scripted", model: "scripted", inputTokens: 100, outputTokens: 50, steps: 2, durationMs: 1200 },
  } }, status("completed"));
}

export const startMockAgent = () => createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const [, , , id, verb] = request.url.split("/");
  const input = body ? JSON.parse(body) : {};
  let work;
  if (!id && !tasks.has(input.taskId)) {
    const task = { id: input.taskId, prompt: input.prompt, seq: 0 };
    tasks.set(task.id, task);
    work = () => run(task);
  } else if (verb === "approvals") {
    const task = tasks.get(id);
    work = async () => {
      await send(task, status("running"));
      await finish(task, input.decision === "approved" ? "Placed the order" : "Skipped the order");
    };
  } else if (verb) {
    const next = { cancel: "cancelled", pause: "paused", resume: "running" }[verb];
    // A seeded task was never sent here. Its events continue after the seeded ones.
    const task = tasks.get(id) ?? { id, prompt: "", seq: 100 };
    tasks.set(id, task);
    work = () => send(task, status(next));
  }
  response.writeHead(202, { "content-type": "application/json" }).end("{}");
  work?.().catch((error) => console.error("[mock agent]", error));
}).listen(AGENT_PORT);
