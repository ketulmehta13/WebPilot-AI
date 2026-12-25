import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { connectDb } from "@/lib/mongodb";
import { errorResponse, readBody } from "@/lib/route";
import { verifySignature } from "@/lib/signing";
import { agentCallbackSchema } from "@/lib/validations/agent-events";
import { applyAgentEvents } from "@/services/agent-events.service";

export const maxDuration = 30;
const MAX_BODY_BYTES = 4_400_000; // just under Vercel's 4.5 MB limit

/** Signed service-to-service callback. No cookies are involved, so there is no origin check here. */
export async function POST(request) {
  try {
    const body = await readBody(request, MAX_BODY_BYTES);
    const { pathname } = new URL(request.url);
    if (!verifySignature(env().AGENT_SERVICE_SECRET, request.headers, "POST", pathname, body)) {
      throw new AppError(401, "BAD_SIGNATURE", "Invalid signature.");
    }
    const callback = agentCallbackSchema.parse(JSON.parse(body));
    await connectDb();
    return NextResponse.json(await applyAgentEvents(callback));
  } catch (error) {
    return errorResponse(error);
  }
}
