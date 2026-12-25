import "server-only";
import { destroySession } from "@/lib/auth";
import { ACTIVE_STATUSES } from "@/lib/constants";
import {
  AgentExecution, ApprovalRequest, AuthToken, BrowserSession, Notification, Screenshot, Session, Task, TaskEvent, TaskResult, UsageRecord,
  User, UserMemory, Workflow,
} from "@/models";
import * as agent from "./agent.service";
import { publicTask } from "./task.service";
import { checkPassword, listMemories, publicUser } from "./user.service";
import { publicWorkflow } from "./workflow.service";

/** Everything the user created, as one JSON document. Streamed, because it can be larger than fits in memory. */
export function exportStream(user) {
  async function* parts() {
    const workflows = await Workflow.find({ user: user._id }).sort({ createdAt: 1 }).lean();
    const { emailEnabled: _, ...profile } = publicUser(user);
    const head = { exportedAt: new Date(), user: profile, notes: await listMemories(user._id), workflows: workflows.map(publicWorkflow) };
    yield `${JSON.stringify(head).slice(0, -1)},"tasks":[`;
    let first = true;
    for await (const task of Task.find({ user: user._id }).sort({ createdAt: 1 }).lean().cursor({ batchSize: 50 })) {
      const [result, approvals] = await Promise.all([
        TaskResult.findOne({ task: task._id }).select("report columns rows sources verification -_id").lean(),
        ApprovalRequest.find({ task: task._id }).select("description reason url status createdAt decidedAt -_id").lean(),
      ]);
      yield `${first ? "" : ","}\n${JSON.stringify({ ...publicTask(task), result, approvals })}`;
      first = false;
    }
    yield "\n]}\n";
  }
  return ReadableStream.from(parts()).pipeThrough(new TextEncoderStream());
}

/** Deletes the account and all its data. The user goes last, so that after a failure they can sign in and try again. */
export async function deleteAccount(user, password) {
  await checkPassword(user._id, password, "password");
  const scope = { user: user._id };
  await Promise.all([Session.deleteMany(scope), Workflow.deleteMany(scope)]); // nothing new can start from here on
  const active = await Task.find({ ...scope, status: { $in: ACTIVE_STATUSES } }).select("_id").lean();
  // If the engine cannot be reached now, it stops at its next callback, because the task no longer exists.
  await Promise.allSettled(active.map((task) => agent.controlTask(String(task._id), "cancel")));
  await Task.deleteMany(scope);
  await Promise.all(
    [AgentExecution, ApprovalRequest, AuthToken, BrowserSession, Notification, Screenshot, TaskEvent, TaskResult, UsageRecord, UserMemory]
      .map((model) => model.deleteMany(scope)),
  );
  await User.deleteOne({ _id: user._id });
  await destroySession();
}
