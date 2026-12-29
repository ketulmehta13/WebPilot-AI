import { NextResponse } from "next/server";
import { logError } from "@/lib/log";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { connectDb, soon } from "@/lib/mongodb";
import { enforceRateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/route";
import { Task } from "@/models";
import { getRunner } from "@/services/runner.service";

export const dynamic = "force-dynamic";

const EMAIL_TROUBLE_MS = 10 * 60_000;

async function look(request) {
  const { connection } = await connectDb();
  await enforceRateLimit("health", clientIp(request), { limit: 60, windowSeconds: 60 }); // adding ?x=1 to the address avoids the cache
  await connection.db.admin().ping();
  const [runner, waiting] = await Promise.all([getRunner(), Task.countDocuments({ status: "queued" })]);
  return { runner, waiting };
}

/** Public: how each part is doing, without anything about users or addresses. 503 only when the database is down, because nothing works then. */
export async function GET(request) {
  const checkedAt = new Date().toISOString();
  try {
    const { runner, waiting } = await soon(look(request));
    const quickMode = Boolean(env().GEMINI_API_KEY);
    const mailTrouble = runner.emailFailedAt && Date.now() - runner.emailFailedAt < EMAIL_TROUBLE_MS;
    const parts = {
      api: { status: "ok" },
      database: { status: "ok" },
      queue: { status: runner.alive ? "ok" : "down", waiting },
      worker: { status: runner.online ? "ok" : "down", lastSeenAt: runner.lastSeenAt, running: runner.running, capacity: runner.capacity },
      ai: { status: quickMode || runner.provider ? "ok" : "unknown", provider: runner.provider, quickMode },
      email: { status: !env().SMTP_URL ? "off" : mailTrouble ? "down" : "ok" },
    };
    const status = Object.values(parts).some((part) => part.status === "down") ? "degraded" : "ok";
    // Vercel answers from its cache for some seconds, so a full launch day does not mean a query per visitor.
    return NextResponse.json({ status, checkedAt, parts }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=10" } });
  } catch (error) {
    if (error instanceof AppError) return NextResponse.json({ error: error.code, message: error.message }, { status: error.status, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
    logError("[health]", error.name, error.message);
    const unknown = { status: "unknown" };
    return NextResponse.json(
      { status: "down", checkedAt, parts: { api: { status: "ok" }, database: { status: "down" }, queue: unknown, worker: unknown, ai: unknown, email: unknown } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
