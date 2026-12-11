import { getDb, createDraft, listItems } from "@cv/db";
import { ok, route, jsonBody } from "@/lib/api";

export const GET = route(async (req, user) => {
  const url = new URL(req.url);
  const db = await getDb();
  let cityId = url.searchParams.get("cityId") ?? undefined;
  // Non-super-admins are scoped to their assigned cities.
  if (user.role !== "SUPER_ADMIN" && user.cityIds.length > 0) {
    if (cityId && !user.cityIds.includes(cityId)) return ok([], { meta: { nextCursor: null } });
    cityId ??= user.cityIds[0];
  }
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 25) || 25, 100);
  const r = await listItems(db, { cityId, cursor: url.searchParams.get("cursor") ?? undefined, limit });
  return ok(r.data, { meta: { nextCursor: r.nextCursor } });
});

export const POST = route(async (req, user) => {
  const body = await jsonBody(req);
  const r = await createDraft(await getDb(), user, body);
  return ok(r, { status: 201 });
}, { mutation: true });
