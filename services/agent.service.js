import "server-only";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { signatureHeaders } from "@/lib/signing";

const TIMEOUT_MS = 8_000;

class AgentUnavailable extends AppError {
  constructor(message = "The agent engine is not reachable right now.") {
    super(502, "AGENT_UNAVAILABLE", message);
  }
}

/** Signed call to the Python engine. 4xx answers become AppErrors; anything else means "unavailable". */
async function callAgent(method, path, payload) {
  const { AGENT_SERVICE_URL, AGENT_SERVICE_SECRET } = env();
  const body = payload === undefined ? "" : JSON.stringify(payload);
  let response;
  try {
    response = await fetch(new URL(path, AGENT_SERVICE_URL), {
      method,
      body: body || undefined,
      headers: { "Content-Type": "application/json", ...signatureHeaders(AGENT_SERVICE_SECRET, method, path, body) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    console.error("[agent]", method, path, error.message);
    throw new AgentUnavailable();
  }
  const json = await response.json().catch(() => null);
  if (response.ok) return json;
  console.error("[agent]", method, path, response.status, json?.detail);
  // Only the engine answers with a detail. A tunnel or proxy in front of a stopped engine sends a 404 page of its own.
  if (!json?.detail) throw new AgentUnavailable();
  if (response.status === 404) throw new AppError(404, "AGENT_TASK_UNKNOWN", "The agent engine has no record of this task.");
  if (response.status === 409) throw new AppError(409, "CONFLICT", json?.detail ?? "Not possible in the current state.");
  throw new AgentUnavailable("The agent engine rejected the request.");
}

export const startTask = (spec) => callAgent("POST", "/v1/tasks", spec);
export const controlTask = (id, action) => callAgent("POST", `/v1/tasks/${id}/${action}`);
export const submitApproval = (id, approvalId, decision) =>
  callAgent("POST", `/v1/tasks/${id}/approvals/${approvalId}`, { decision });
