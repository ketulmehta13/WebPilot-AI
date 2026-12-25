import { defineModel, ownedBy, Schema } from "./define.js";

// Only an HMAC of the cookie token is stored, so a database leak does not leak live sessions.
const schema = new Schema(
  {
    user: { ...ownedBy, index: true },
    tokenHash: { type: String, required: true, unique: true },
    userAgent: { type: String, maxlength: 300 },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true },
);

export default defineModel("Session", schema);
