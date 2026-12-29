import "server-only";
import Ably from "ably";
import { logError } from "@/lib/log";
import { env } from "@/lib/env";

let client;

function ably() {
  const { REALTIME_API_KEY: key, REALTIME_API_SECRET: secret } = env();
  if (!key || !secret) return null;
  return (client ??= new Ably.Rest({ key: `${key}:${secret}` }));
}

const channelFor = (userId) => `user:${userId}`;

/** Short-lived token limited to subscribing to the user's own channel; null when realtime is not configured. */
export async function createRealtimeToken(userId) {
  const rest = ably();
  if (!rest) return null;
  const channel = channelFor(userId);
  const tokenRequest = await rest.auth.createTokenRequest({
    clientId: String(userId),
    capability: { [channel]: ["subscribe"] },
    ttl: 60 * 60 * 1000,
  });
  return { channel, tokenRequest };
}

/**
 * Tells browsers that a task changed. The message carries no task content: clients fetch the
 * new events from the API, so MongoDB stays the single source of truth and a lost message costs nothing.
 */
export async function notifyTask(userId, taskId, { seq, status }) {
  try {
    await ably()?.channels.get(channelFor(userId)).publish("task", { taskId: String(taskId), seq, status });
  } catch (error) {
    logError("[realtime] publish failed", error.message);
  }
}
