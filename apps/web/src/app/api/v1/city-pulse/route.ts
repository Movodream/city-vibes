import { NextResponse } from "next/server";
import { createHash, randomUUID } from "node:crypto";
import { getDb, listPublicFeed, resolveCityName } from "@cv/db";

// Public, read-only. Eligibility is re-checked on every origin request. A 5 s shared-cache window protects Atlas
// under app-open bursts; a pause or withdrawal is therefore visible within ~5 s (stale-while-revalidate hides latency).
// An ETag lets the app ask "has anything changed?" and get an empty 304 back when it has not.
export const dynamic = "force-dynamic";

const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: { code, message, ...extra, requestId: randomUUID() } }, { status });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  // `cityName` is the full city name, for example "Udaipur". `cityId` still works for apps built before the change, with the old short code or the name.
  const given = (q.get("cityName") ?? q.get("cityId") ?? "").trim();
  if (!given || given.length > 60) return fail(400, "VALIDATION_ERROR", "cityName required", { fieldErrors: { cityName: ["Required"] } });
  try {
    const db = await getDb();
    const cityName = await resolveCityName(db, given);
    const data = cityName ? await listPublicFeed(db, cityName) : []; // an unknown city has nothing live
    const body = JSON.stringify({ data, meta: { nextCursor: null } });
    const etag = `"${createHash("sha1").update(body).digest("base64url").slice(0, 22)}"`;
    const headers = { "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=10", ETag: etag };
    if (req.headers.get("if-none-match") === etag) return new NextResponse(null, { status: 304, headers });
    return new NextResponse(JSON.stringify({ data, meta: { nextCursor: null, serverTime: new Date().toISOString() } }), { headers: { ...headers, "Content-Type": "application/json" } });
  } catch (e) {
    const requestId = randomUUID();
    console.error({ requestId, err: e });
    return NextResponse.json({ error: { code: "INTERNAL", message: "Temporary failure", requestId } }, { status: 503 });
  }
}
