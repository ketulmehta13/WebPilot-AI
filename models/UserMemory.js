import { defineModel, ownedBy, Schema } from "./define.js";

const schema = new Schema(
  {
    user: ownedBy,
    content: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

schema.index({ user: 1, createdAt: -1 });

export default defineModel("UserMemory", schema);
