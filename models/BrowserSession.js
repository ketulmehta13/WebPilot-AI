import { defineModel, ownedBy, Schema, taskRef } from "./define.js";

const schema = new Schema(
  {
    user: ownedBy,
    task: taskRef,
    sessionId: { type: String, required: true, unique: true },
    status: { type: String, enum: ["active", "closed"], default: "active" },
    currentUrl: { type: String, maxlength: 2000, default: null },
    pageTitle: { type: String, maxlength: 300, default: null },
    lastScreenshot: { type: Schema.Types.ObjectId, ref: "Screenshot", default: null },
    startedAt: { type: Date, required: true },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ user: 1, startedAt: -1 });
schema.index({ task: 1 });

export default defineModel("BrowserSession", schema);
