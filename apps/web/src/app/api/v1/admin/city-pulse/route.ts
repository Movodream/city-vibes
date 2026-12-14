import { getDb, createDraft, listItems, resolveCityName } from "@cv/db";
import { ok, route, jsonBody } from "@/lib/api";

export const GET = route(async (req, user) => {
  const url = new URL(req.url);
  const db = await getDb();
  let cityName = url.searchParams.get("cityName") ?? url.searchParams.get("cityId") ?? undefined;
  if (cityName) cityName = (await resolveCityName(db, cityName)) ?? cityName;
  // Non-super-admins are scoped to their assigned cities.
  if (user.role !== "SUPER_ADMIN" && user.cityNames.length > 0) {
    if (cityName && !user.cityNames.includes(cityName)) return ok([], { meta: { nextCursor: null } });
    cityName ??= user.cityNames[0];
  }
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 25) || 25, 100);
  const r = await listItems(db, { cityName, cursor: url.searchParams.get("cursor") ?? undefined, limit });
  return ok(r.data, { meta: { nextCursor: r.nextCursor } });
});

export const POST = route(async (req, user) => {
  const body = await jsonBody(req);
  const r = await createDraft(await getDb(), user, body);
  return ok(r, { status: 201 });
}, { mutation: true });
