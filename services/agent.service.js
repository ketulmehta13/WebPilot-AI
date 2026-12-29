import "server-only";
import { logError } from "@/lib/log";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { signatureHeaders } from "@/lib/signing";
import { recordReachable, recordUnreachable } from "./runner.service";

const TIMEOUT_MS = 8_000;

class AgentUnavailable extends AppError {
  /** `waking`: something is there but does not answer yet, as on a host that sleeps when idle. The call itself wakes it. */
  constructor(message = "The agent engine is not reachable right now.", waking = false) {
    super(502, "AGENT_UNAVAILABLE", message);
    this.waking = waking;
  }
}

/** Signed call to the Python engine. 4xx answers become AppErrors; anything else means "unavailable". */
async function callAgent(method, path, payload, timeout = TIMEOUT_MS) {
  const { AGENT_SERVICE_URL, AGENT_SERVICE_SECRET } = env();
  const body = payload === undefined ? "" : JSON.stringify(payload);
  let response;
  try {
    response = await fetch(new URL(path, AGENT_SERVICE_URL), {
      method,
      body: body || undefined,
      headers: { "Content-Type": "application/json", ...signatureHeaders(AGENT_SERVICE_SECRET, method, path, body) },
      signal: AbortSignal.timeout(timeout),
      cache: "no-store",
    });
  } catch (error) {
    logError("[agent]", method, path, error.message);
    await recordUnreachable();
    throw new AgentUnavailable(undefined, error.name === "TimeoutError");
  }
  const json = await response.json().catch(() => null);
  if (response.ok && json) {
    await recordReachable();
    return json;
  }
  logError("[agent]", method, path, response.status, json?.detail);
  // Only the engine answers with a detail. A tunnel or proxy in front of a stopped engine sends a 404 page of its own.
  if (!json?.detail) {
    await recordUnreachable();
    throw new AgentUnavailable(undefined, response.status >= 502);
  }
  await recordReachable();
  if (response.status === 404) throw new AppError(404, "AGENT_TASK_UNKNOWN", "The agent engine has no record of this task.");
  if (response.status === 409) throw new AppError(409, "CONFLICT", json?.detail ?? "Not possible in the current state.");
  throw new AgentUnavailable("The agent engine rejected the request.");
}

/** While the engine is known to be away, one short try is enough: the user is waiting for an answer. */
export const startTask = (spec, { hurry = false } = {}) => callAgent("POST", "/v1/tasks", spec, hurry ? 3_000 : TIMEOUT_MS);
export const getTask = (id) => callAgent("GET", `/v1/tasks/${id}`);
export const ping = () => callAgent("GET", "/health", undefined, 5_000).then(() => true, () => false);
/** Asks for about a minute until the engine answers. */
export async function waitUntilAwake(tries = 12) {
  for (let i = 0; i < tries; i++) {
    if (await ping()) return true;
    await new Promise((done) => setTimeout(done, 5_000));
  }
  return false;
}
export const controlTask = (id, action) => callAgent("POST", `/v1/tasks/${id}/${action}`);
export const submitApproval = (id, approvalId, decision) =>
  callAgent("POST", `/v1/tasks/${id}/approvals/${approvalId}`, { decision });
