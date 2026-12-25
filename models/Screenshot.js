import { DAY_SECONDS, defineModel, ownedBy, Schema, taskRef } from "./define.js";

// Screenshots can contain personal data, so they expire automatically.
const schema = new Schema({
  user: ownedBy,
  task: taskRef,
  seq: { type: Number, required: true },
  mime: { type: String, enum: ["image/jpeg", "image/png"], required: true },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 14 * DAY_SECONDS } },
});

schema.index({ task: 1, seq: 1 }, { unique: true });

export default defineModel("Screenshot", schema);
