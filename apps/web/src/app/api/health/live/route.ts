import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Liveness: the process is up and can answer. Never touches the database, so a database outage doesn't restart a healthy app. */
export function GET() {
  return NextResponse.json(
    { status: "healthy", service: "city-vibes", checks: { application: "healthy" } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
