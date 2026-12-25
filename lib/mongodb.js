import "server-only";
import mongoose from "mongoose";
import { env } from "./env";

// Serverless instances are reused between requests, and dev hot-reload re-evaluates modules.
// Caching the promise on globalThis keeps one pool per instance in both cases.
const cache = (globalThis.__webpilotMongo ??= { promise: null });

export async function connectDb() {
  if (!cache.promise) {
    cache.promise = mongoose
      .connect(env().MONGODB_URI, {
        maxPoolSize: 10,
        minPoolSize: 0,
        maxIdleTimeMS: 60_000,
        serverSelectionTimeoutMS: 8_000,
        bufferCommands: false,
        // Production indexes are created with `npm run db:indexes`, not on cold start.
        autoIndex: env().NODE_ENV !== "production",
      })
      .catch((error) => {
        cache.promise = null; // let the next request retry
        throw error;
      });
  }
  return cache.promise;
}
