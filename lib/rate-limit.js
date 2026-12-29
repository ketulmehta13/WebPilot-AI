import "server-only";
import { RateLimit } from "@/models";
import { AppError } from "./errors";

function windowOf(windowSeconds) {
  const windowMs = windowSeconds * 1000;
  const start = Math.floor(Date.now() / windowMs) * windowMs;
  return { start, resetsAt: new Date(start + windowMs) };
}

/** Adds one to a fixed-window counter in MongoDB, so it holds across serverless instances. */
export async function countUp(bucket, subject, { windowSeconds }) {
  const { start, resetsAt } = windowOf(windowSeconds);
  const id = `${bucket}:${subject}:${start}`;
  const increment = () =>
    RateLimit.findOneAndUpdate({ _id: id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: resetsAt } }, { upsert: true, returnDocument: "after" }).lean();
  // Two first requests can race on the upsert; the loser retries as a plain update.
  const { count } = await increment().catch((e) => (e.code === 11000 ? increment() : Promise.reject(e)));
  return { count, resetsAt, giveBack: () => RateLimit.updateOne({ _id: id }, { $inc: { count: -1 } }) };
}

/** Reads counters without changing them. */
export async function countsOf(buckets, windowSeconds) {
  const { start, resetsAt } = windowOf(windowSeconds);
  const found = await RateLimit.find({ _id: { $in: buckets.map(([bucket, subject]) => `${bucket}:${subject}:${start}`) } }).lean();
  return { counts: [0, ...found.map((d) => d.count)], resetsAt };
}

export async function enforceRateLimit(bucket, subject, { limit, windowSeconds }) {
  const { count, resetsAt } = await countUp(bucket, subject, { windowSeconds });
  if (count > limit) {
    const retryAfter = Math.max(1, Math.ceil((resetsAt - Date.now()) / 1000));
    throw new AppError(429, "RATE_LIMITED", `Too many requests. Try again in ${retryAfter}s.`, { retryAfter });
  }
}
