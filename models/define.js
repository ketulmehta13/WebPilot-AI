import mongoose from "mongoose";

/** Register a model once; dev hot-reload re-evaluates modules and would otherwise throw. */
export function defineModel(name, schema) {
  return mongoose.models[name] ?? mongoose.model(name, schema);
}

export const { Schema } = mongoose;

export const ownedBy = { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true };
export const taskRef = { type: Schema.Types.ObjectId, ref: "Task", required: true, immutable: true };

export const DAY_SECONDS = 86_400;
