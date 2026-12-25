import { EVENT_TYPES } from "../lib/constants.js";
import { DAY_SECONDS, defineModel, ownedBy, Schema, taskRef } from "./define.js";

const schema = new Schema({
  user: ownedBy,
  task: taskRef,
  seq: { type: Number, required: true },
  type: { type: String, enum: EVENT_TYPES, required: true },
  agent: { type: String, default: null },
  message: { type: String, maxlength: 1000, default: "" },
  url: { type: String, maxlength: 2000, default: null },
  progress: { type: Number, default: null },
  payload: { type: Schema.Types.Mixed, default: {} },
  at: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 90 * DAY_SECONDS } },
});

// Unique (task, seq) makes webhook redelivery harmless and serves the cursor query.
schema.index({ task: 1, seq: 1 }, { unique: true });

export default defineModel("TaskEvent", schema);
