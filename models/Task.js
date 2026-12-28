import { APPROVAL_MODES, PROVIDERS, TASK_STATUSES } from "../lib/constants.js";
import { defineModel, ownedBy, Schema } from "./define.js";

const plan = new Schema(
  { objective: String, steps: { type: [String], default: undefined }, successCriteria: { type: [String], default: undefined } },
  { _id: false },
);

const schema = new Schema(
  {
    user: ownedBy,
    workflow: { type: Schema.Types.ObjectId, ref: "Workflow", default: null },
    scheduled: { type: Boolean, default: false }, // started by a schedule, so nobody may be watching
    title: { type: String, required: true, maxlength: 140 },
    prompt: { type: String, required: true, maxlength: 4000 },
    startUrl: { type: String, maxlength: 2000, default: null },

    // Snapshot of the policy at creation; later preference changes never widen a running task.
    policy: {
      allowedDomains: { type: [String], default: [] },
      blockedDomains: { type: [String], default: [] },
      approvalMode: { type: String, enum: APPROVAL_MODES, default: "consequential" },
      provider: { type: String, enum: PROVIDERS, default: "default" },
      maxSteps: { type: Number, min: 5, max: 60, default: 30 },
    },

    status: { type: String, enum: TASK_STATUSES, default: "pending" },
    // "quick": the web app reads the pages itself. "browser": Quick mode found that it needs the engine.
    mode: { type: String, enum: ["quick", "browser", null], default: null },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    currentAgent: { type: String, default: null },
    currentAction: { type: String, maxlength: 500, default: null },
    currentUrl: { type: String, maxlength: 2000, default: null },
    plan: { type: plan, default: null },
    verification: { type: String, enum: ["passed", "partial", "failed", null], default: null },
    error: { code: String, message: String },

    idempotencyKey: { type: String, maxlength: 100 },
    dispatchedAt: { type: Date, default: null },
    dispatchError: { type: String, default: null },
    checkedAt: { type: Date, default: null }, // when the engine was last asked whether it still knows this task
    closedHere: { type: Boolean, default: false }, // ended by the web app without the engine, which must stop if it still works on it
    lastSeq: { type: Number, default: 0 }, // highest engine event applied to this document
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ user: 1, createdAt: -1 });
schema.index({ user: 1, status: 1, createdAt: -1 });
schema.index({ status: 1, updatedAt: 1 }); // tasks the engine did not accept yet
schema.index({ user: 1, workflow: 1, createdAt: -1 });
schema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

export default defineModel("Task", schema);
