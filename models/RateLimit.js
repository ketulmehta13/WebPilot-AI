import { defineModel, Schema } from "./define.js";

const schema = new Schema({
  _id: String, // "<bucket>:<subject>:<window start>"
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

export default defineModel("RateLimit", schema);
