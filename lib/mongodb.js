import "server-only";
import mongoose from "mongoose";
import { env } from "./env";

const PATIENCE_MS = 6_000;

export class DatabaseUnavailable extends Error {}

/** Whether an error means that the database cannot be reached, rather than that something is wrong with the request. */
export const isDatabaseProblem = (error) =>
  error instanceof DatabaseUnavailable || /^Mongo(ose)?(ServerSelection|Network|NetworkTimeout|PoolCleared|NotConnected|TopologyClosed)/.test(error?.name ?? "");

/** Gives up on database work that hangs. A server that is there but does not answer would otherwise hold a request for most of a minute. */
export async function soon(work, ms = PATIENCE_MS) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new DatabaseUnavailable("The database did not answer in time")), ms); });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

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
        socketTimeoutMS: 20_000,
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
