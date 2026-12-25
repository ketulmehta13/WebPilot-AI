import { defineModel, ownedBy, Schema, taskRef } from "./define.js";

const schema = new Schema(
  {
    user: ownedBy,
    task: { ...taskRef, unique: true },
    report: { type: String, required: true, maxlength: 100_000 }, // markdown
    columns: { type: [String], default: [] },
    rows: { type: [[String]], default: [] },
    sources: { type: [{ _id: false, url: String, title: String }], default: [] },
    verification: {
      status: { type: String, enum: ["passed", "partial", "failed"], required: true },
      summary: { type: String, default: "" },
      issues: { type: [String], default: [] },
    },
  },
  { timestamps: true },
);

schema.index({ user: 1, createdAt: -1 });

export default defineModel("TaskResult", schema);
