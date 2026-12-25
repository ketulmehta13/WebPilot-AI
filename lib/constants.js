export const TASK_STATUSES = [
  "pending", // stored, not yet accepted by the agent engine
  "queued",
  "running",
  "paused",
  "awaiting_approval",
  "completed",
  "failed",
  "cancelled",
];
export const TERMINAL_STATUSES = ["completed", "failed", "cancelled"];
export const ACTIVE_STATUSES = TASK_STATUSES.filter((s) => !TERMINAL_STATUSES.includes(s));

export const AGENTS = ["planner", "navigator", "safety", "executor", "extractor", "verifier", "recovery", "reporter"];
export const PROVIDERS = ["default", "anthropic", "gemini", "openai"];
export const APPROVAL_MODES = ["consequential", "every_action"];

export const EVENT_TYPES = [
  "status",
  "session.started",
  "session.closed",
  "agent.started",
  "agent.completed",
  "plan",
  "action",
  "screenshot",
  "approval.requested",
  "approval.resolved",
  "extraction",
  "verification",
  "error",
  "result",
];

export const isTerminal = (status) => TERMINAL_STATUSES.includes(status);
