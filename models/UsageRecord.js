import { defineModel, ownedBy, Schema, taskRef } from "./define.js";

// One record per task with absolute values, so applying the same callback twice changes nothing.
const schema = new Schema(
  {
    user: ownedBy,
    task: { ...taskRef, unique: true },
    provider: { type: String, default: null },
    model: { type: String, default: null },
    inputTokens: { type: Number, min: 0, default: 0 },
    outputTokens: { type: Number, min: 0, default: 0 },
    steps: { type: Number, min: 0, default: 0 },
    durationMs: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true },
);

schema.index({ user: 1, createdAt: -1 });

export default defineModel("UsageRecord", schema);
