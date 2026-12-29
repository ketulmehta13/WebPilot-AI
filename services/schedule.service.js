import "server-only";
import { logError } from "@/lib/log";
import { AppError, notFound } from "@/lib/errors";
import { nextRun } from "@/lib/schedule";
import { User, Workflow } from "@/models";
import { deliverNotifications } from "./email.service";
import * as agent from "./agent.service";
import { getRunner } from "./runner.service";
import { closeStalledTasks } from "./task-end.service";
import { checkSilentTasks, resendPendingTasks } from "./task.service";
import { publicWorkflow, renderPrompt, runWorkflow } from "./workflow.service";

const BATCH = 10;
const CLAIM_MS = 120_000; // if the function dies while starting a task, another tick tries again after this
const RETRY_MS = 60_000;

export async function setSchedule(userId, id, { variables: given, ...when }) {
  const workflow = await Workflow.findOne({ _id: id, user: userId }).lean();
  if (!workflow) throw notFound("Workflow");
  const variables = Object.fromEntries(workflow.variables.filter((v) => given[v.name]).map((v) => [v.name, given[v.name]]));
  renderPrompt(workflow, variables); // nobody is there to fill in a missing value later
  const nextRunAt = nextRun(when);
  const updated = await Workflow.findOneAndUpdate(
    { _id: id, user: userId }, { $set: { schedule: { ...when, variables, nextRunAt, checkAt: nextRunAt } } }, { returnDocument: "after", runValidators: true },
  ).lean();
  if (!updated) throw notFound("Workflow");
  return publicWorkflow(updated);
}

export async function removeSchedule(userId, id) {
  const updated = await Workflow.findOneAndUpdate({ _id: id, user: userId }, { $set: { schedule: null } }, { returnDocument: "after" }).lean();
  if (!updated) throw notFound("Workflow");
  return publicWorkflow(updated);
}

/** Called by the agent engine about twice a minute. */
export async function tick(now = new Date()) {
  if ((await getRunner()).unreachableAt) await agent.ping(); // notices when its address works again
  const due = await Workflow.find({ "schedule.checkAt": { $lte: now } }).sort({ "schedule.checkAt": 1 }).limit(BATCH).lean();
  const started = await Promise.all(due.map((workflow) => runDue(workflow, now).catch((error) => logError("[schedule]", error))));
  const resent = await resendPendingTasks(now);
  await closeStalledTasks();
  await checkSilentTasks(now.getTime());
  await deliverNotifications();
  return { started: started.filter(Boolean).length, resent };
}

async function runDue(workflow, now) {
  const { nextRunAt, checkAt, variables } = workflow.schedule;
  // `nextRunAt` identifies this occurrence, and `checkAt` is when to look at it again. Only one tick wins the claim.
  const mine = { _id: workflow._id, "schedule.nextRunAt": nextRunAt };
  const claim = await Workflow.updateOne(
    { ...mine, "schedule.checkAt": checkAt }, { "schedule.checkAt": new Date(now.getTime() + CLAIM_MS) }, { timestamps: false },
  );
  if (!claim.modifiedCount) return false;

  const finish = (lastError) => {
    const next = nextRun(workflow.schedule, now); // from now: however many runs an outage swallowed, only one is made up for
    return Workflow.updateOne(
      mine, { "schedule.nextRunAt": next, "schedule.checkAt": next, "schedule.lastError": lastError }, { timestamps: false },
    );
  };
  const user = await User.findById(workflow.user).lean();
  if (!user) return false;
  const key = `schedule-${workflow._id}-${nextRunAt.getTime()}`; // a repeated attempt finds the task it already created
  try {
    await runWorkflow(user, workflow._id, { variables: variables ?? {} }, key, { scheduled: true });
  } catch (error) {
    if (error.code === "TOO_MANY_ACTIVE") {
      const message = "Waiting for one of your active tasks to finish.";
      await Workflow.updateOne(
        mine, { "schedule.checkAt": new Date(now.getTime() + RETRY_MS), "schedule.lastError": message }, { timestamps: false },
      );
      return false;
    }
    if (!(error instanceof AppError)) throw error; // for example a database problem: the claim runs out and it is tried again
    await finish(error.message);
    return false;
  }
  await finish(null);
  return true;
}
