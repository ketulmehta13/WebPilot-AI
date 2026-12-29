import "server-only";
import { after } from "next/server";
import { ACTIVE_STATUSES, isTerminal } from "@/lib/constants";
import { blockedReason } from "@/lib/blocked-sites";
import { env } from "@/lib/env";
import { compareResults } from "@/lib/diff";
import { AppError, notFound } from "@/lib/errors";
import {
  AgentExecution, ApprovalRequest, BrowserSession, Screenshot, Task, TaskEvent, TaskResult, UsageRecord, User, UserMemory,
} from "@/models";
import * as agent from "./agent.service";
import { demoSteps, takeDemoRun } from "./demo.service";
import { canRunQuick, closeStalledQuickTasks, runQuickTask } from "./quick.service";
import { getRunner } from "./runner.service";
import { cancelHere, closeStalledTasks, failHere } from "./task-end.service";

const WAKING = "The task runner is waking up.";

const id = (value) => (value ? String(value) : null);

export function publicTask(t) {
  return {
    id: id(t._id),
    workflowId: id(t.workflow),
    title: t.title,
    prompt: t.prompt,
    startUrl: t.startUrl,
    policy: {
      allowedDomains: t.policy.allowedDomains,
      blockedDomains: t.policy.blockedDomains,
      approvalMode: t.policy.approvalMode,
      maxSteps: t.policy.maxSteps,
    },
    status: t.status,
    mode: t.mode ?? null,
    progress: t.progress,
    currentAgent: t.currentAgent,
    currentAction: t.currentAction,
    currentUrl: t.currentUrl,
    plan: t.plan,
    verification: t.verification,
    error: t.error?.message ? { code: t.error.code, message: t.error.message } : null,
    dispatchError: t.dispatchError,
    waking: t.status === "pending" && t.dispatchError === WAKING,
    createdAt: t.createdAt,
    startedAt: t.startedAt,
    finishedAt: t.finishedAt,
  };
}

const publicApproval = (a) => ({
  id: a.approvalId,
  taskId: id(a.task),
  action: a.action,
  description: a.description,
  reason: a.reason,
  url: a.url,
  status: a.status,
  createdAt: a.createdAt,
  decidedAt: a.decidedAt,
  expiresAt: a.expiresAt,
});

async function ownedTask(userId, taskId) {
  const task = await Task.findOne({ _id: taskId, user: userId }).lean();
  if (!task) throw notFound("Task");
  return task;
}

const titleFrom = (prompt) => {
  const line = prompt.split("\n")[0].trim();
  return line.length > 100 ? `${line.slice(0, 99).trimEnd()}…` : line;
};

const closeStalled = (userId) => Promise.all([closeStalledQuickTasks(userId), closeStalledTasks(userId)]);

/** Hands a stored task to the engine. The task id is the engine's idempotency key, so repeating this is safe. */
async function dispatch(task, { wake = true } = {}) {
  const [memories, runner] = await Promise.all([UserMemory.find({ user: task.user }).sort({ createdAt: -1 }).limit(50).lean(), getRunner()]);
  try {
    await agent.startTask({
      taskId: id(task._id),
      prompt: task.prompt,
      startUrl: task.startUrl,
      policy: task.policy,
      memories: memories.map((m) => m.content),
    }, { hurry: !runner.online && runner.lastSeenAt !== null });
  } catch (error) {
    if (error.code === "AGENT_UNAVAILABLE" && canRunQuick(task)) {
      const claimed = await Task.findOneAndUpdate(
        { _id: task._id, status: "pending" },
        { status: "running", mode: "quick", startedAt: new Date(), currentAction: "Starting in Quick mode", dispatchError: null },
        { returnDocument: "after" },
      ).lean();
      if (claimed) {
        after(async () => {
          await runQuickTask(claimed, memories.map((m) => m.content));
          if (error.waking && wake) await sendWhenAwake(task._id); // in case Quick mode gave the task back
        });
      }
      return claimed ?? Task.findById(task._id).lean();
    }
    // The task stays "pending" and can be retried; a lost response is harmless because of the idempotency key.
    const dispatchError = task.mode === "browser" && task.dispatchError !== WAKING ? task.dispatchError : error.waking && wake ? WAKING : error.message;
    if (error.waking && wake) after(() => sendWhenAwake(task._id));
    return Task.findByIdAndUpdate(task._id, { dispatchError }, { returnDocument: "after" }).lean();
  }
  // A callback may already have moved the task on, so only advance it from "pending".
  await Task.updateOne({ _id: task._id, status: "pending" }, { status: "queued" });
  return Task.findByIdAndUpdate(
    task._id, { dispatchedAt: new Date(), dispatchError: null }, { returnDocument: "after" },
  ).lean();
}

async function sendWhenAwake(taskId) {
  const { matchedCount } = await Task.updateOne({ _id: taskId, status: "pending" }, { dispatchError: WAKING });
  if (!matchedCount) return;
  await agent.waitUntilAwake();
  const task = await Task.findOne({ _id: taskId, status: "pending" }).lean();
  if (task) await dispatch(task, { wake: false });
}

export async function createTask(user, { prompt, startUrl = null, allowedDomains, title, workflow = null, scheduled = false }, idempotencyKey, visitor = null) {
  if (idempotencyKey) {
    const existing = await Task.findOne({ user: user._id, idempotencyKey }).lean();
    if (existing) return publicTask(existing);
  }
  const blocked = startUrl && blockedReason(new URL(startUrl).hostname);
  if (blocked) throw new AppError(400, "BLOCKED_SITE", blocked, { fields: { startUrl: blocked } });
  await closeStalled(user._id);
  const max = env().MAX_ACTIVE_TASKS_PER_USER;
  const tooMany = () =>
    new AppError(409, "TOO_MANY_ACTIVE", `You already have ${max} active tasks. Wait for one to finish or cancel it.`);
  if ((await Task.countDocuments({ user: user._id, status: { $in: ACTIVE_STATUSES } })) >= max) {
    throw tooMany();
  }

  const prefs = user.preferences;
  const giveBack = await takeDemoRun(user, { prompt, startUrl }, visitor);
  let task;
  try {
    task = await Task.create({
      user: user._id,
      workflow,
      scheduled,
      title: title ?? titleFrom(prompt),
      prompt,
      startUrl,
      policy: {
        allowedDomains: allowedDomains?.length ? allowedDomains : prefs.allowedDomains,
        blockedDomains: prefs.blockedDomains,
        approvalMode: prefs.approvalMode,
        provider: prefs.provider,
        maxSteps: demoSteps(user, prefs.maxSteps),
      },
      ...(idempotencyKey && { idempotencyKey }),
    });
  } catch (error) {
    await giveBack();
    if (error.code !== 11000 || !idempotencyKey) throw error;
    return publicTask(await Task.findOne({ user: user._id, idempotencyKey }).lean()); // lost a double-submit race
  }
  // Simultaneous requests can all pass the first check. Counting again after the insert closes that gap.
  if ((await Task.countDocuments({ user: user._id, status: { $in: ACTIVE_STATUSES } })) > max) {
    await Promise.all([Task.deleteOne({ _id: task._id }), giveBack()]);
    throw tooMany();
  }
  return publicTask(await dispatch(task.toObject()));
}

/** Tasks the engine did not accept, for example during a restart. They are sent again automatically for a day. */
export async function resendPendingTasks(now) {
  const waiting = await Task.find({
    status: "pending", updatedAt: { $lte: new Date(now - 60_000) }, createdAt: { $gte: new Date(now - 86_400_000) },
  }).sort({ updatedAt: 1 }).limit(10).lean();
  const sent = await Promise.all(waiting.map((task) => dispatch(task, { wake: false })));
  return sent.filter((task) => task && !task.dispatchError).length;
}

/**
 * Asks the engine about tasks that have been silent for a while. If it no longer knows one, for example because its queue was lost,
 * the task is sent again if it never started, and otherwise ended: it could have done something that must not happen twice.
 */
export async function checkSilentTasks(now) {
  const silent = await Task.find({
    status: { $in: ["queued", "running", "paused", "awaiting_approval"] }, mode: { $ne: "quick" }, updatedAt: { $lt: new Date(now - 180_000) },
    $or: [{ checkedAt: null }, { checkedAt: { $lt: new Date(now - 600_000) } }],
  }).sort({ updatedAt: 1 }).limit(10).lean();
  await Promise.all(silent.map(async (task) => {
    await Task.updateOne({ _id: task._id }, { checkedAt: new Date(now) }, { timestamps: false });
    try {
      await agent.getTask(id(task._id));
    } catch (error) {
      if (error.code !== "AGENT_TASK_UNKNOWN") return;
      if (task.lastSeq > 0 || task.status !== "queued") return failHere(task, "RUNNER_LOST", "The task runner lost this task, so it could not be finished. Start it again.");
      const waiting = await Task.findOneAndUpdate({ _id: task._id, status: "queued", lastSeq: 0 }, { status: "pending" }, { returnDocument: "after" }).lean();
      if (waiting) await dispatch(waiting, { wake: false });
    }
  }));
}

/** Where a waiting task stands in the line that all users share. */
async function placeInLine(task) {
  if (!["queued", "pending"].includes(task.status)) return null;
  const [ahead, runner] = await Promise.all([Task.countDocuments({ status: { $in: ["queued", "pending"] }, createdAt: { $lt: task.createdAt } }), getRunner()]);
  return { position: ahead + 1, capacity: runner.capacity };
}

export async function listTasks(userId, { page, limit, status, workflow, q }) {
  await closeStalled(userId);
  const filter = { user: userId };
  if (status) filter.status = status === "active" ? { $in: ACTIVE_STATUSES } : status;
  if (workflow) filter.workflow = workflow;
  if (q) filter.prompt = { $regex: RegExp.escape(q), $options: "i" };
  const [items, total] = await Promise.all([
    Task.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Task.countDocuments(filter),
  ]);
  return { items: items.map(publicTask), page, pages: Math.max(1, Math.ceil(total / limit)), total };
}

/** Everything the live view needs apart from the event stream. */
export async function getTaskDetail(userId, taskId) {
  await closeStalled(userId);
  const task = await ownedTask(userId, taskId);
  const [executions, approvals, session, result, queue] = await Promise.all([
    AgentExecution.find({ task: taskId, user: userId }).sort({ startedAt: 1 }).limit(500).lean(),
    ApprovalRequest.find({ task: taskId, user: userId }).sort({ createdAt: -1 }).limit(50).lean(),
    BrowserSession.findOne({ task: taskId, user: userId }).sort({ startedAt: -1 }).lean(),
    TaskResult.findOne({ task: taskId, user: userId }).lean(),
    placeInLine(task),
  ]);
  return {
    task: publicTask(task),
    queue,
    executions: executions.map((e) => ({
      id: e.executionId, agent: e.agent, status: e.status, summary: e.summary,
      durationMs: e.durationMs, inputTokens: e.inputTokens, outputTokens: e.outputTokens,
    })),
    approvals: approvals.map(publicApproval),
    session: session && {
      status: session.status, url: session.currentUrl, title: session.pageTitle, screenshotId: id(session.lastScreenshot),
    },
    result: result && publicResult(result),
    changes: result && (await changesSinceLastRun(task, result)),
  };
}

/** What is different from the last successful run of the same task, whether it was scheduled or repeated by hand. */
export async function changesSinceLastRun(task, result) {
  if (!result.rows.length) return null;
  const previous = await Task.findOne({
    user: task.user, prompt: task.prompt, startUrl: task.startUrl, status: "completed", createdAt: { $lt: task.createdAt },
  }).sort({ createdAt: -1 }).select("_id finishedAt").lean();
  const before = previous && (await TaskResult.findOne({ task: previous._id }).select("columns rows").lean());
  const changes = before && compareResults(before, result);
  return changes && { ...changes, taskId: id(previous._id), since: previous.finishedAt };
}

/** Starts the same task again, under the user's current settings. */
export async function rerunTask(user, taskId, idempotencyKey, visitor) {
  const { prompt, startUrl, title, workflow, policy } = await ownedTask(user._id, taskId);
  return createTask(user, { prompt, startUrl, title, workflow, allowedDomains: policy.allowedDomains }, idempotencyKey, visitor);
}

const publicResult = (r) => ({
  report: r.report, columns: r.columns, rows: r.rows, sources: r.sources, verification: r.verification, createdAt: r.createdAt,
});

export async function getResult(userId, taskId) {
  const result = await TaskResult.findOne({ task: taskId, user: userId }).lean();
  if (!result) throw notFound("Result");
  return publicResult(result);
}

export async function listEvents(userId, taskId, { after, limit }) {
  await ownedTask(userId, taskId);
  const events = await TaskEvent.find({ task: taskId, user: userId, seq: { $gt: after } }).sort({ seq: 1 }).limit(limit).lean();
  return events.map(({ seq, type, agent: name, message, url, progress, payload, at }) => ({
    seq, type, agent: name, message, url, progress, payload, at,
  }));
}

export async function getScreenshot(userId, taskId, screenshotId) {
  const shot = await Screenshot.findOne({ _id: screenshotId, task: taskId, user: userId }).lean();
  if (!shot) throw notFound("Screenshot");
  return { mime: shot.mime, bytes: new Uint8Array(shot.data.buffer) };
}

export async function deleteTask(userId, taskId) {
  const task = await ownedTask(userId, taskId);
  if (!isTerminal(task.status)) throw new AppError(409, "TASK_ACTIVE", "Cancel the task before deleting it.");
  const scope = { task: taskId, user: userId };
  // The usage record stays, so analytics totals remain correct.
  await Promise.all([TaskEvent, Screenshot, TaskResult, AgentExecution, ApprovalRequest, BrowserSession].map((m) => m.deleteMany(scope)));
  await Task.deleteOne({ _id: taskId, user: userId });
}

async function cancelTask(task) {
  if (task.mode === "quick") {
    // Quick mode looks at the status before each step and stops.
    await Task.updateOne({ _id: task._id, status: "running" }, { status: "cancelled", finishedAt: new Date(), currentAgent: null, currentAction: null });
    return;
  }
  try {
    await agent.controlTask(id(task._id), "cancel");
  } catch (error) {
    if (!["AGENT_TASK_UNKNOWN", "AGENT_UNAVAILABLE"].includes(error.code)) throw error;
    // The engine is away or never had the task. If it still works on it, the answer to its next callback tells it to stop.
    await cancelHere(task);
  }
}

export async function runTaskAction(userId, taskId, action) {
  const task = await ownedTask(userId, taskId);
  if (isTerminal(task.status)) throw new AppError(409, "TASK_FINISHED", `This task is already ${task.status}.`);
  if (action === "cancel") await cancelTask(task);
  else if (action === "retry") {
    if (task.status !== "pending") throw new AppError(409, "ALREADY_SENT", "The agent engine already has this task.");
    await dispatch(task);
  } else if (task.mode === "quick") throw new AppError(409, "CONFLICT", "A task in Quick mode cannot be paused.");
  else await agent.controlTask(taskId, action);
  // Pause, resume and cancel show up through the engine's own status callback.
  return publicTask(await ownedTask(userId, taskId));
}

export async function listPendingApprovals(userId) {
  const approvals = await ApprovalRequest.find({ user: userId, status: "pending", expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 }).limit(20).lean();
  return approvals.map(publicApproval);
}

export async function decideApproval(userId, taskId, approvalId, decision) {
  const scope = { approvalId, task: taskId, user: userId };
  const claimed = await ApprovalRequest.findOneAndUpdate(
    { ...scope, status: "pending", expiresAt: { $gt: new Date() } },
    { status: decision, decidedAt: new Date() },
    { returnDocument: "after" },
  ).lean();
  if (!claimed) {
    const existing = await ApprovalRequest.findOne(scope).lean();
    if (!existing) throw notFound("Approval request");
    throw new AppError(409, "ALREADY_DECIDED", "This request was already decided or has expired.");
  }
  try {
    await agent.submitApproval(taskId, approvalId, decision);
  } catch (error) {
    await ApprovalRequest.updateOne({ ...scope, status: decision }, { status: "pending", decidedAt: null });
    throw error;
  }
  return publicApproval(claimed);
}

export async function listBrowserSessions(userId, { page, limit }) {
  const [sessions, total] = await Promise.all([
    BrowserSession.find({ user: userId }).sort({ startedAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("task", "title status").lean(),
    BrowserSession.countDocuments({ user: userId }),
  ]);
  return {
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    total,
    items: sessions.filter((s) => s.task).map((s) => ({
      id: s.sessionId,
      taskId: id(s.task._id),
      taskTitle: s.task.title,
      taskStatus: s.task.status,
      status: s.status,
      url: s.currentUrl,
      title: s.pageTitle,
      screenshotId: id(s.lastScreenshot),
      startedAt: s.startedAt,
      closedAt: s.closedAt,
    })),
  };
}

export async function getAnalytics(userId, days, timezone) {
  const user = (await User.findById(userId).select("_id").lean())._id;
  const match = { $match: { user, createdAt: { $gte: new Date(Date.now() - days * 86_400_000) } } };
  const day = { $dateToString: { date: "$createdAt", format: "%Y-%m-%d", timezone } };
  const countIf = (status) => ({ $sum: { $cond: [{ $eq: ["$status", status] }, 1, 0] } });

  const [byDay, usageByDay, [usage], byAgent] = await Promise.all([
    Task.aggregate([
      match,
      { $group: { _id: day, total: { $sum: 1 }, completed: countIf("completed"), failed: countIf("failed"), cancelled: countIf("cancelled") } },
      { $sort: { _id: 1 } },
    ]),
    UsageRecord.aggregate([
      match,
      { $group: { _id: day, tokens: { $sum: { $add: ["$inputTokens", "$outputTokens"] } } } },
      { $sort: { _id: 1 } },
    ]),
    UsageRecord.aggregate([
      match,
      { $group: {
        _id: null, inputTokens: { $sum: "$inputTokens" }, outputTokens: { $sum: "$outputTokens" },
        steps: { $sum: "$steps" }, avgDurationMs: { $avg: "$durationMs" },
      } },
    ]),
    AgentExecution.aggregate([
      { $match: { user, startedAt: match.$match.createdAt } },
      { $group: { _id: "$agent", runs: { $sum: 1 }, tokens: { $sum: { $add: ["$inputTokens", "$outputTokens"] } }, avgDurationMs: { $avg: "$durationMs" } } },
      { $sort: { tokens: -1, runs: -1 } },
    ]),
  ]);

  const sum = (key) => byDay.reduce((n, d) => n + d[key], 0);
  const tokens = new Map(usageByDay.map((d) => [d._id, d.tokens]));
  const counts = new Map(byDay.map((d) => [d._id, d]));
  return {
    days,
    totals: {
      tasks: sum("total"), completed: sum("completed"), failed: sum("failed"), cancelled: sum("cancelled"),
      inputTokens: usage?.inputTokens ?? 0, outputTokens: usage?.outputTokens ?? 0,
      steps: usage?.steps ?? 0, avgDurationMs: usage?.avgDurationMs ?? null,
    },
    daily: [...new Set([...counts.keys(), ...tokens.keys()])].sort().map((date) => {
      const { total = 0, completed = 0, failed = 0, cancelled = 0 } = counts.get(date) ?? {};
      return { date, total, completed, failed, cancelled, tokens: tokens.get(date) ?? 0 };
    }),
    agents: byAgent.map((a) => ({ agent: a._id, runs: a.runs, tokens: a.tokens, avgDurationMs: a.avgDurationMs })),
  };
}
