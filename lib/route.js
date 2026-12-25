import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "./auth";
import { env } from "./env";
import { AppError } from "./errors";
import { connectDb } from "./mongodb";
import { enforceRateLimit } from "./rate-limit";
import { verifySignature } from "./signing";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MAX_BODY_BYTES = 64 * 1024;

export function clientIp(request) {
  return request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}

/** CSRF defence on top of SameSite=Lax: a state-changing request must come from our own origin. */
function assertSameOrigin(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const allowed = origin && (origin === new URL(env().NEXT_PUBLIC_APP_URL).origin || URL.parse(origin)?.host === host);
  if (!allowed) throw new AppError(403, "BAD_ORIGIN", "Cross-origin request rejected.");
}

export async function readBody(request, maxBytes) {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) {
    throw new AppError(413, "TOO_LARGE", "Request body is too large.");
  }
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) throw new AppError(413, "TOO_LARGE", "Request body is too large.");
  return text;
}

export function errorResponse(error) {
  if (error instanceof AppError) {
    const { retryAfter, ...extra } = error.extra;
    return NextResponse.json(
      { error: { code: error.code, message: error.message, ...extra } },
      { status: error.status, headers: retryAfter ? { "Retry-After": String(retryAfter) } : undefined },
    );
  }
  if (error instanceof z.ZodError) {
    const fields = Object.fromEntries(error.issues.map((i) => [i.path.join("."), i.message]));
    return NextResponse.json(
      { error: { code: "INVALID_INPUT", message: error.issues[0]?.message ?? "Invalid input.", fields } },
      { status: 400 },
    );
  }
  console.error("[api]", error);
  return NextResponse.json({ error: { code: "INTERNAL", message: "Something went wrong on our side." } }, { status: 500 });
}

/**
 * Wraps a route handler with origin check, authentication, rate limiting, body validation and error mapping.
 * The handler returns plain data, or a Response for non-JSON replies.
 */
export function route(handler, { auth = true, body, rateLimit, status = 200 } = {}) {
  return async (request, context) => {
    try {
      const mutating = MUTATING.has(request.method);
      if (mutating) assertSameOrigin(request);
      await connectDb();

      const user = auth ? await getCurrentUser() : null;
      if (auth && !user) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");

      const limit = rateLimit ?? (mutating ? { name: "write", limit: 60, windowSeconds: 60 } : { name: "read", limit: 300, windowSeconds: 60 });
      await enforceRateLimit(limit.name, user ? String(user._id) : clientIp(request), limit);

      let input;
      if (body) {
        const text = await readBody(request, MAX_BODY_BYTES);
        let json;
        try {
          json = JSON.parse(text || "{}");
        } catch {
          throw new AppError(400, "INVALID_JSON", "Request body is not valid JSON.");
        }
        input = body.parse(json);
      }

      const result = await handler({
        request,
        user,
        userId: user?._id,
        input,
        params: await context.params,
        query: Object.fromEntries(new URL(request.url).searchParams),
      });
      if (result instanceof Response) return result;
      return NextResponse.json({ data: result ?? null }, { status, headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Wraps a signed call from the agent engine. No cookies are involved, so there is no origin check here. */
export function signedRoute(handler, maxBytes) {
  return async (request) => {
    try {
      const body = await readBody(request, maxBytes);
      if (!verifySignature(env().AGENT_SERVICE_SECRET, request.headers, "POST", new URL(request.url).pathname, body)) {
        throw new AppError(401, "BAD_SIGNATURE", "Invalid signature.");
      }
      await connectDb();
      return NextResponse.json(await handler(JSON.parse(body)));
    } catch (error) {
      return errorResponse(error);
    }
  };
}
