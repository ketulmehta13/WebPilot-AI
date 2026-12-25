import { signedRoute } from "@/lib/route";
import { agentCallbackSchema } from "@/lib/validations/agent-events";
import { applyAgentEvents } from "@/services/agent-events.service";

export const maxDuration = 30;
const MAX_BODY_BYTES = 4_400_000; // just under Vercel's 4.5 MB limit

export const POST = signedRoute((body) => applyAgentEvents(agentCallbackSchema.parse(body)), MAX_BODY_BYTES);
