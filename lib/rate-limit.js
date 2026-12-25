import "server-only";
import { RateLimit } from "@/models";
import { AppError } from "./errors";

/** Fixed-window counter in MongoDB, so the limit holds across serverless instances. */
export async function enforceRateLimit(bucket, subject, { limit, windowSeconds }) {
  const windowMs = windowSeconds * 1000;
  const start = Math.floor(Date.now() / windowMs) * windowMs;
  const id = `${bucket}:${subject}:${start}`;
  const increment = () =>
    RateLimit.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start + windowMs) } },
      { upsert: true, returnDocument: "after" },
    ).lean();

  // Two first requests can race on the upsert; the loser retries as a plain update.
  const doc = await increment().catch((e) => (e.code === 11000 ? increment() : Promise.reject(e)));
  if (doc.count > limit) {
    const retryAfter = Math.max(1, Math.ceil((start + windowMs - Date.now()) / 1000));
    throw new AppError(429, "RATE_LIMITED", `Too many requests. Try again in ${retryAfter}s.`, { retryAfter });
  }
}
