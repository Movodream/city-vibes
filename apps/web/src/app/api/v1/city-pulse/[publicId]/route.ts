import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb, getPublicItem } from "@cv/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await ctx.params;
  const requestId = randomUUID();
  if (!/^CV-\d{6}$/.test(publicId)) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Not found", requestId } }, { status: 404 });
  try {
    const item = await getPublicItem(await getDb(), publicId);
    // Hidden and absent look identical to callers.
    if (!item) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Not found", requestId } }, { status: 404 });
    return NextResponse.json({ data: item, meta: { serverTime: new Date().toISOString() } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error({ requestId, err: e });
    return NextResponse.json({ error: { code: "INTERNAL", message: "Temporary failure", requestId } }, { status: 503 });
  }
}
