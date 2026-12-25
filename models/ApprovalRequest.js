import { defineModel, ownedBy, Schema, taskRef } from "./define.js";

const schema = new Schema(
  {
    user: ownedBy,
    task: taskRef,
    approvalId: { type: String, required: true, unique: true },
    action: { type: String, required: true, maxlength: 60 },
    description: { type: String, required: true, maxlength: 1000 },
    reason: { type: String, maxlength: 500, default: "" },
    url: { type: String, maxlength: 2000, default: null },
    status: { type: String, enum: ["pending", "approved", "rejected", "expired"], default: "pending" },
    decidedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

schema.index({ user: 1, status: 1, createdAt: -1 });
schema.index({ task: 1, createdAt: -1 });

export default defineModel("ApprovalRequest", schema);
