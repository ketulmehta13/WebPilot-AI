import "server-only";
import { logError } from "@/lib/log";
import { SystemStatus } from "@/models";

const MAIN = { _id: "main" };
const SILENT_MS = 90_000; // the engine reports every 30 seconds

const save = (values) => SystemStatus.updateOne(MAIN, { $set: values }, { upsert: true });
/** Notes about the state of things must never break the work itself. */
const quietly = (work) => work.catch((error) => logError("[status]", error.message));

/** The engine calls the scheduler every 30 seconds; that call is its sign of life. Older engines send no details. */
export const recordHeartbeat = ({ workers = null, running = null, capacity = null, provider = null } = {}) =>
  save({ seenAt: new Date(), workers, running, capacity, provider });

export const recordReachable = () => quietly(SystemStatus.updateOne({ ...MAIN, unreachableAt: { $ne: null } }, { unreachableAt: null }));
export const recordUnreachable = () => quietly(save({ unreachableAt: new Date() }));
export const recordEmail = (ok) => quietly(ok ? SystemStatus.updateOne({ ...MAIN, emailFailedAt: { $ne: null } }, { emailFailedAt: null }) : save({ emailFailedAt: new Date() }));

/** Whether tasks can run now, and what the engine last said about itself. */
export async function getRunner(now = Date.now()) {
  const status = await SystemStatus.findById("main").lean();
  const alive = Boolean(status?.seenAt) && now - status.seenAt <= SILENT_MS;
  return {
    online: alive && status.workers !== 0 && !status.unreachableAt,
    alive, // it reports to us, even if we cannot reach it
    lastSeenAt: status?.seenAt ?? null,
    unreachableAt: status?.unreachableAt ?? null,
    running: alive ? status.running : null,
    capacity: status?.capacity ?? null,
    provider: status?.provider ?? null,
    emailFailedAt: status?.emailFailedAt ?? null,
  };
}
