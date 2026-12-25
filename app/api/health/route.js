import { NextResponse } from "next/server";
import { connectDb } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { connection } = await connectDb();
    await connection.db.admin().ping();
    return NextResponse.json({ status: "ok" });
  } catch (error) {
    console.error("[health]", error);
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
}
