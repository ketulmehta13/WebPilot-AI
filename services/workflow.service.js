import "server-only";
import { AppError, notFound } from "@/lib/errors";
import { PLACEHOLDER } from "@/lib/validations/workflow";
import { Workflow } from "@/models";
import { createTask } from "./task.service";

export const publicWorkflow = (w) => ({
  id: String(w._id),
  name: w.name,
  description: w.description,
  promptTemplate: w.promptTemplate,
  startUrl: w.startUrl,
  allowedDomains: w.allowedDomains,
  variables: w.variables.map(({ name, label, defaultValue }) => ({ name, label, defaultValue })),
  schedule: w.schedule && {
    days: w.schedule.days, time: w.schedule.time, timezone: w.schedule.timezone, variables: w.schedule.variables ?? {},
    nextRunAt: w.schedule.nextRunAt, overdue: Date.now() - w.schedule.nextRunAt > 120_000, lastError: w.schedule.lastError,
  },
  runCount: w.runCount,
  lastRunAt: w.lastRunAt,
  updatedAt: w.updatedAt,
});

async function ownedWorkflow(userId, id) {
  const workflow = await Workflow.findOne({ _id: id, user: userId }).lean();
  if (!workflow) throw notFound("Workflow");
  return workflow;
}

export async function listWorkflows(userId, { page, limit }) {
  const [items, total] = await Promise.all([
    Workflow.find({ user: userId }).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Workflow.countDocuments({ user: userId }),
  ]);
  return { items: items.map(publicWorkflow), page, pages: Math.max(1, Math.ceil(total / limit)), total };
}

export const getWorkflow = async (userId, id) => publicWorkflow(await ownedWorkflow(userId, id));

export const createWorkflow = async (userId, input) => publicWorkflow(await Workflow.create({ ...input, user: userId }));

export async function updateWorkflow(userId, id, input) {
  const workflow = await Workflow.findOneAndUpdate(
    { _id: id, user: userId }, { $set: input }, { returnDocument: "after", runValidators: true },
  ).lean();
  if (!workflow) throw notFound("Workflow");
  return publicWorkflow(workflow);
}

export async function deleteWorkflow(userId, id) {
  const { deletedCount } = await Workflow.deleteOne({ _id: id, user: userId });
  if (!deletedCount) throw notFound("Workflow");
}

export function renderPrompt(workflow, values) {
  const defaults = new Map(workflow.variables.map((v) => [v.name, v]));
  return workflow.promptTemplate.replace(PLACEHOLDER, (_, name) => {
    const value = (Object.hasOwn(values, name) && values[name]) || defaults.get(name)?.defaultValue;
    if (!value) {
      const message = `Fill in "${defaults.get(name)?.label ?? name}".`;
      throw new AppError(400, "MISSING_VARIABLE", message, { fields: { [name]: message } });
    }
    return value;
  });
}

export async function runWorkflow(user, id, { variables }, idempotencyKey, { scheduled = false, visitor = null } = {}) {
  const workflow = await ownedWorkflow(user._id, id);
  const prompt = renderPrompt(workflow, variables);
  if (prompt.length > 4000) throw new AppError(400, "INVALID_INPUT", "The filled-in task is longer than 4000 characters.");
  const task = await createTask(
    user,
    { prompt, startUrl: workflow.startUrl, allowedDomains: workflow.allowedDomains, title: workflow.name, workflow: workflow._id, scheduled },
    idempotencyKey, visitor,
  );
  await Workflow.updateOne({ _id: id }, { $inc: { runCount: 1 }, lastRunAt: new Date() }, { timestamps: false });
  return task;
}
