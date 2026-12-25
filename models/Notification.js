import { DAY_SECONDS, defineModel, ownedBy, Schema } from "./define.js";

// Emails about scheduled tasks that still have to be sent. Kept for two days, so a repeated callback finds them.
const schema = new Schema({
  user: ownedBy,
  key: { type: String, required: true, unique: true }, // one per task event, so repeated callbacks do not send twice
  subject: { type: String, required: true, maxlength: 200 },
  text: { type: String, required: true, maxlength: 4000 },
  attempts: { type: Number, default: 0 },
  sentAt: { type: Date, default: null },
  nextTryAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 2 * DAY_SECONDS } },
});

schema.index({ sentAt: 1, nextTryAt: 1 });

export default defineModel("Notification", schema);
