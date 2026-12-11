import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb, listPublicFeed } from "@cv/db";

// Public, read-only. Eligibility is re-checked on every origin request. A 5 s shared-cache window protects Atlas
// under app-open bursts; a pause or withdrawal is therefore visible within ~5 s (stale-while-revalidate hides latency).
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const cityId = new URL(req.url).searchParams.get("cityId");
  if (!cityId || !/^[A-Z0-9_-]{2,10}$/i.test(cityId)) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "cityId required", fieldErrors: { cityId: ["Required"] }, requestId: randomUUID() } }, { status: 400 });
  }
  try {
    const data = await listPublicFeed(await getDb(), cityId.toUpperCase());
    return NextResponse.json({ data, meta: { nextCursor: null, serverTime: new Date().toISOString() } }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=10" } });
  } catch (e) {
    const requestId = randomUUID();
    console.error({ requestId, err: e });
    return NextResponse.json({ error: { code: "INTERNAL", message: "Temporary failure", requestId } }, { status: 503 });
  }
}
