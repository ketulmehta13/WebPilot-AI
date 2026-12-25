import { z } from "zod";
import { AGENTS, TASK_STATUSES } from "../constants";
import { objectId } from "./common";

const text = (max) => z.string().transform((v) => v.slice(0, max));
const count = z.number().int().min(0);
const envelope = {
  seq: z.number().int().positive(),
  at: z.iso.datetime({ offset: true }),
  agent: z.enum(AGENTS).nullish(),
  message: text(1000).default(""),
  url: text(2000).nullish(),
  progress: z.number().min(0).max(100).nullish(),
};
const verificationStatus = z.enum(["passed", "partial", "failed"]);
const verification = z.object({ status: verificationStatus, summary: text(2000), issues: z.array(text(500)).max(20) });

const event = (type, payload) => z.object({ ...envelope, type: z.literal(type), payload });

export const agentEvent = z.discriminatedUnion("type", [
  event("status", z.object({
    status: z.enum(TASK_STATUSES).exclude(["pending"]),
    error: z.object({ code: text(60), message: text(1000) }).nullish(),
  })),
  event("session.started", z.object({ sessionId: z.string().max(64) })),
  event("session.closed", z.object({ sessionId: z.string().max(64) })),
  event("agent.started", z.object({ executionId: z.string().max(64) })),
  event("agent.completed", z.object({
    executionId: z.string().max(64),
    status: z.enum(["succeeded", "failed"]),
    durationMs: count,
    inputTokens: count,
    outputTokens: count,
    summary: text(1000),
  })),
  event("plan", z.object({ objective: text(1000), steps: z.array(text(500)).max(20), successCriteria: z.array(text(500)).max(20) })),
  event("action", z.object({ action: text(60), outcome: z.enum(["ok", "error", "blocked"]), detail: text(1000).default("") })),
  event("screenshot", z.object({
    sessionId: z.string().max(64),
    title: text(300).default(""),
    mime: z.enum(["image/jpeg", "image/png"]),
    image: z.base64().max(3_000_000),
  })),
  event("approval.requested", z.object({
    approvalId: z.string().max(64),
    action: text(60),
    description: text(1000),
    reason: text(500).default(""),
    expiresAt: z.iso.datetime({ offset: true }),
  })),
  event("approval.resolved", z.object({ approvalId: z.string().max(64), decision: z.enum(["approved", "rejected", "expired"]) })),
  event("extraction", z.object({ added: count, total: count })),
  event("verification", verification),
  event("error", z.object({ code: text(60), detail: text(1000), recoverable: z.boolean() })),
  event("result", z.object({
    report: text(100_000),
    columns: z.array(text(120)).max(30),
    rows: z.array(z.array(text(2000)).max(30)).max(500),
    sources: z.array(z.object({ url: text(2000), title: text(300) })).max(100),
    verification,
    usage: z.object({
      provider: text(40), model: text(100), inputTokens: count, outputTokens: count, steps: count, durationMs: count,
    }),
  })),
]);

export const agentCallbackSchema = z.object({ taskId: objectId, events: z.array(agentEvent).min(1).max(50) });
