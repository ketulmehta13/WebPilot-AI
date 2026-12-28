import { defineModel, Schema } from "./define.js";

/** One document, "main": what is known about the parts that run outside the web app. */
const schema = new Schema({
  _id: String,
  seenAt: { type: Date, default: null }, // last sign of life from the engine
  workers: { type: Number, default: null }, // null: an engine that does not report it
  running: { type: Number, default: null },
  capacity: { type: Number, default: null },
  provider: { type: String, default: null },
  unreachableAt: { type: Date, default: null }, // the engine may be alive while its public address is not
  emailFailedAt: { type: Date, default: null },
});

export default defineModel("SystemStatus", schema);
