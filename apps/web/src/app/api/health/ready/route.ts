import { NextResponse } from "next/server";
import { getDb } from "@cv/db";

export const dynamic = "force-dynamic";

/** Readiness: the app can serve traffic, which needs the database to answer a ping (limited to 3 s so a probe never hangs). */
export async function GET() {
  let database: "healthy" | "unhealthy" = "unhealthy";
  try {
    const db = await getDb();
    await db.command({ ping: 1 }, { timeoutMS: 3000 });
    database = "healthy";
  } catch {
    database = "unhealthy";
  }
  const healthy = database === "healthy";
  return NextResponse.json(
    { status: healthy ? "healthy" : "unhealthy", service: "city-vibes", checks: { application: "healthy", database } },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
