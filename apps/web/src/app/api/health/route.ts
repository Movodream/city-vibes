import { NextResponse } from "next/server";
import { getDb } from "@cv/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    const hb = await db.collection<{ _id: string; at: Date }>("worker_heartbeat").findOne({ _id: "main" });
    const workerAgeS = hb ? Math.round((Date.now() - hb.at.getTime()) / 1000) : null;
    return NextResponse.json({ status: "ok", db: "up", workerHeartbeatAgeSeconds: workerAgeS });
  } catch {
    return NextResponse.json({ status: "degraded", db: "down" }, { status: 503 });
  }
}
