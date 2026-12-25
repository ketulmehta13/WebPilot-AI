import { defineModel, ownedBy, Schema } from "./define.js";

// Links sent by email: password reset and address confirmation. Only an HMAC of the token is stored.
const schema = new Schema(
  {
    user: ownedBy,
    purpose: { type: String, enum: ["reset", "verify"], required: true },
    email: { type: String, required: true }, // the address the link was sent to
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true },
);

schema.index({ user: 1, purpose: 1 });

export default defineModel("AuthToken", schema);
