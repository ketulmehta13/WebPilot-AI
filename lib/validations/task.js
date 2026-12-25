import { z } from "zod";
import { TASK_STATUSES } from "../constants";
import { domainList, objectId, optionalUrl, pagination } from "./common";

export const createTaskSchema = z.object({
  prompt: z.string().trim().min(10, "Describe the task in at least 10 characters").max(4000),
  startUrl: optionalUrl,
  allowedDomains: domainList.optional(),
});

export const idempotencyKey = z.string().min(8).max(100).regex(/^[\w-]+$/).optional();

export const listTasksSchema = pagination.extend({
  status: z.enum(["active", ...TASK_STATUSES]).optional(),
  workflow: objectId.optional(),
  q: z.string().trim().max(100).optional(),
});

export const listEventsSchema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const decisionSchema = z.object({ decision: z.enum(["approved", "rejected"]) });
export const taskAction = z.enum(["cancel", "pause", "resume", "retry"]);
