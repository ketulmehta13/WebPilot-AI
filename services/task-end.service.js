import "server-only";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { env } from "@/lib/env";
import { AgentExecution, ApprovalRequest, BrowserSession, Task } from "@/models";
import { queueNotification } from "./email.service";

/** Closes what may still be open when a task ends. `scope`: { user, task }. */
export const closeOpenParts = (scope, at) => Promise.all([
  ApprovalRequest.updateMany({ ...scope, status: "pending" }, { status: "expired" }),
  BrowserSession.updateMany({ ...scope, status: "active" }, { status: "closed", closedAt: at }),
  AgentExecution.updateMany({ ...scope, status: "running" }, { status: "failed" }),
]);

/** Ends a task without the engine. If the engine still works on it, its next callback is told to stop. */
async function endHere(task, values) {
  const at = new Date();
  const { modifiedCount } = await Task.updateOne(
    { _id: task._id, status: { $in: ACTIVE_STATUSES } },
    { ...values, closedHere: true, finishedAt: at, dispatchError: null, currentAgent: null, currentAction: null },
  );
  if (modifiedCount) await closeOpenParts({ user: task.user, task: task._id }, at);
  return modifiedCount > 0;
}

export const cancelHere = (task) => endHere(task, { status: "cancelled" });

export async function failHere(task, code, message) {
  if (!(await endHere(task, { status: "failed", error: { code, message } })) || !task.scheduled) return;
  const link = new URL(`/dashboard/tasks/${task._id}`, env().NEXT_PUBLIC_APP_URL).href;
  await queueNotification(task.user, `${task._id}:end`, {
    subject: `Failed: ${task.title}`, text: `Your scheduled task “${task.title}” did not succeed. ${message}\n\nSee what happened: ${link}`,
  });
}

const HOUR = 3_600_000;
const GIVE_UP = [
  { statuses: ["pending"], field: "createdAt", after: 24 * HOUR, code: "NOT_STARTED", message: "The task runner was offline for a day, so this task never started. Start it again." },
  { statuses: ["queued", "running"], field: "updatedAt", after: 24 * HOUR, code: "RUNNER_LOST", message: "The task runner went offline during this task and did not come back within a day. Start it again." },
  { statuses: ["paused", "awaiting_approval"], field: "updatedAt", after: 72 * HOUR, code: "WAITED_TOO_LONG", message: "This task waited for an answer for three days and was closed. Start it again." },
];

/** Gives up on tasks that nothing will move any more. Also runs when a user opens their tasks, because the engine may be off for good. */
export async function closeStalledTasks(user) {
  const now = Date.now();
  await Promise.all(GIVE_UP.map(async ({ statuses, field, after, code, message }) => {
    const stalled = await Task.find({ ...(user && { user }), mode: { $ne: "quick" }, status: { $in: statuses }, [field]: { $lt: new Date(now - after) } }).limit(50).lean();
    await Promise.all(stalled.map((task) => failHere(task, code, message)));
  }));
}
