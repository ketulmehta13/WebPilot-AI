import { APPROVAL_MODES, PROVIDERS } from "../lib/constants.js";
import { defineModel, Schema } from "./define.js";

const preferences = new Schema(
  {
    allowedDomains: { type: [String], default: [] },
    blockedDomains: { type: [String], default: [] },
    approvalMode: { type: String, enum: APPROVAL_MODES, default: "consequential" },
    provider: { type: String, enum: PROVIDERS, default: "default" },
    emailNotifications: { type: Boolean, default: true },
    maxSteps: { type: Number, min: 5, max: 60, default: 30 },
  },
  { _id: false },
);

const schema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    emailVerifiedAt: { type: Date, default: null },
    passwordHash: { type: String, required: true, select: false },
    preferences: { type: preferences, default: () => ({}) },
  },
  { timestamps: true },
);

export default defineModel("User", schema);
