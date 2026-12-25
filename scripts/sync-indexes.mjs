// Creates missing indexes in MongoDB. Never drops existing ones.
import mongoose from "mongoose";
import * as models from "../models/index.js";

if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is not set.");
  process.exit(1);
}
await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
for (const model of Object.values(models)) {
  await model.createIndexes();
  console.log(`${model.modelName}: indexes ready`);
}
await mongoose.disconnect();
