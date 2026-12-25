import { AGENTS } from "../lib/constants.js";
import { defineModel, ownedBy, Schema, taskRef } from "./define.js";

const schema = new Schema(
  {
    user: ownedBy,
    task: taskRef,
    executionId: { type: String, required: true, unique: true },
    agent: { type: String, enum: AGENTS, required: true },
    status: { type: String, enum: ["running", "succeeded", "failed"], default: "running" },
    summary: { type: String, maxlength: 1000, default: null },
    inputTokens: { type: Number, min: 0, default: 0 },
    outputTokens: { type: Number, min: 0, default: 0 },
    durationMs: { type: Number, min: 0, default: null },
    startedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

schema.index({ task: 1, startedAt: 1 });
schema.index({ user: 1, startedAt: -1 });

export default defineModel("AgentExecution", schema);
