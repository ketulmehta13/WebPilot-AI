import "server-only";
import { after } from "next/server";
import { env } from "@/lib/env";
import { summarizeChanges } from "@/lib/diff";
import { isTerminal, TERMINAL_STATUSES } from "@/lib/constants";
import { scrubDeep } from "@/lib/log";
import { AgentExecution, ApprovalRequest, BrowserSession, Screenshot, Task, TaskEvent, TaskResult, UsageRecord } from "@/models";
import { deliverNotifications, queueNotification } from "./email.service";
import { notifyTask } from "./realtime.service";
import { closeOpenParts } from "./task-end.service";
import { changesSinceLastRun } from "./task.service";

const upsert = { upsert: true };

/**
 * Applies engine callbacks to MongoDB. Delivery is at-least-once, so every write is idempotent:
 * upserts are keyed by engine ids, and the task document only moves forward in `lastSeq`.
 * Returns `stop: true` when the engine should abandon the task.
 */
export async function applyAgentEvents({ taskId, events }, { quick = false } = {}) {
  const task = await Task.findById(taskId).select("user status lastSeq mode closedHere scheduled title prompt startUrl createdAt").lean();
  if (!task || (isTerminal(task.status) && task.lastSeq === 0)) {
    return { stop: true, lastSeq: 0 }; // deleted, or cancelled before the engine accepted it
  }
  if (task.closedHere) return { stop: true, lastSeq: task.lastSeq }; // cancelled or given up while the engine was away
  if (task.mode === "quick" && !quick) return { stop: true, lastSeq: 0 }; // the web app took it over while the engine was unreachable
  const ordered = events.map(scrubDeep).sort((a, b) => a.seq - b.seq); // no key or password from a page or an address is stored
  for (const event of ordered) await applyEvent(task, event);
  if (task.scheduled && (await queueEmails(task, ordered))) after(() => deliverNotifications());
  const latest = await Task.findById(taskId).select("status lastSeq").lean();
  await notifyTask(task.user, taskId, { seq: ordered.at(-1).seq, status: latest?.status });
  return { stop: false, lastSeq: latest?.lastSeq ?? 0 };
}

/** For scheduled tasks: tells the user when an approval is needed and how the task ended. */
async function queueEmails(task, events) {
  const link = new URL(`/dashboard/tasks/${task._id}`, env().NEXT_PUBLIC_APP_URL).href;
  let news = "";
  if (events.some((e) => e.type === "status" && e.payload.status === "completed")) {
    const result = await TaskResult.findOne({ task: task._id }).lean();
    const changes = result && (await changesSinceLastRun(task, result));
    if (changes) news = `Compared with the last run: ${summarizeChanges(changes)}.\n\n`;
  }
  const mails = events.flatMap(({ seq, type, payload }) => {
    if (type === "approval.requested") {
      const until = new Date(payload.expiresAt).toUTCString();
      return { seq, subject: `Approval needed: ${task.title}`, text: `Your scheduled task “${task.title}” wants to do this and is waiting for your approval until ${until}:\n\n${payload.description}\n\nReview it here: ${link}` };
    }
    if (type !== "status") return [];
    if (payload.status === "completed") return { seq, subject: `Finished: ${task.title}`, text: `Your scheduled task “${task.title}” is finished.\n\n${news}Read the report: ${link}` };
    if (payload.status === "failed") return { seq, subject: `Failed: ${task.title}`, text: `Your scheduled task “${task.title}” did not succeed. ${payload.error?.message ?? ""}\n\nSee what happened: ${link}` };
    return [];
  });
  for (const { seq, ...mail } of mails) await queueNotification(task.user, `${task._id}:${seq}`, mail);
  return mails.length > 0;
}

async function applyEvent(task, event) {
  const scope = { user: task.user, task: task._id };
  const at = new Date(event.at);
  const { payload } = event;
  let stored = payload;

  const set = { lastSeq: event.seq };
  if (event.agent) set.currentAgent = event.agent;
  if (event.url) set.currentUrl = event.url;
  if (event.progress != null) set.progress = event.progress;

  switch (event.type) {
    case "status":
      set.status = payload.status;
      if (payload.status === "running") {
        await Task.updateOne({ _id: task._id, startedAt: null }, { startedAt: at });
      }
      if (payload.error) set.error = payload.error;
      if (isTerminal(payload.status)) {
        Object.assign(set, { finishedAt: at, currentAgent: null, currentAction: null });
        if (payload.status === "completed") set.progress = 100;
        await closeOpenParts(scope, at);
      }
      break;
    case "session.started":
      await BrowserSession.updateOne(
        { sessionId: payload.sessionId }, { $setOnInsert: { ...scope, startedAt: at, currentUrl: event.url ?? null } }, upsert,
      );
      break;
    case "session.closed":
      await BrowserSession.updateOne({ ...scope, sessionId: payload.sessionId }, { status: "closed", closedAt: at });
      break;
    case "agent.started":
      await AgentExecution.updateOne(
        { executionId: payload.executionId }, { $setOnInsert: { ...scope, agent: event.agent, startedAt: at } }, upsert,
      );
      break;
    case "agent.completed": {
      const { executionId, status, durationMs, inputTokens, outputTokens, summary } = payload;
      await AgentExecution.updateOne({ ...scope, executionId }, { status, durationMs, inputTokens, outputTokens, summary });
      break;
    }
    case "plan":
      set.plan = payload;
      break;
    case "action":
      set.currentAction = event.message.slice(0, 500);
      break;
    case "screenshot": {
      const shot = await Screenshot.findOneAndUpdate(
        { task: task._id, seq: event.seq },
        { $setOnInsert: { user: task.user, mime: payload.mime, data: Buffer.from(payload.image, "base64"), createdAt: at } },
        { ...upsert, returnDocument: "after", projection: { _id: 1 } },
      ).lean();
      await BrowserSession.updateOne(
        { ...scope, sessionId: payload.sessionId },
        { lastScreenshot: shot._id, pageTitle: payload.title, currentUrl: event.url ?? null },
      );
      stored = { screenshotId: String(shot._id), title: payload.title };
      break;
    }
    case "approval.requested": {
      const { approvalId, action, description, reason, expiresAt } = payload;
      await ApprovalRequest.updateOne(
        { approvalId },
        { $setOnInsert: { ...scope, action, description, reason, url: event.url ?? null, expiresAt: new Date(expiresAt), createdAt: at } },
        upsert,
      );
      set.currentAction = description.slice(0, 500);
      break;
    }
    case "approval.resolved":
      await ApprovalRequest.updateOne(
        { ...scope, approvalId: payload.approvalId, status: "pending" }, { status: payload.decision, decidedAt: at },
      );
      break;
    case "verification":
      set.verification = payload.status;
      break;
    case "result": {
      const { usage, ...result } = payload;
      await TaskResult.updateOne({ task: task._id }, { $set: result, $setOnInsert: { user: task.user } }, upsert);
      await UsageRecord.updateOne({ task: task._id }, { $set: usage, $setOnInsert: { user: task.user } }, upsert);
      set.verification = result.verification.status;
      stored = { rows: result.rows.length, sources: result.sources.length };
      break;
    }
  }

  // Ignores duplicates and anything that arrives after the task reached a final state.
  await Task.updateOne({ _id: task._id, lastSeq: { $lt: event.seq }, status: { $nin: TERMINAL_STATUSES } }, { $set: set });
  // Written last: the event only becomes visible once everything it refers to is stored.
  await TaskEvent.updateOne(
    { task: task._id, seq: event.seq },
    { $setOnInsert: {
      user: task.user, type: event.type, agent: event.agent ?? null, message: event.message,
      url: event.url ?? null, progress: event.progress ?? null, payload: stored, at,
    } },
    upsert,
  );
}
