import { ObjectId, type Db } from "mongodb";
import { ForbiddenError, ValidationFailed, type Actor } from "./errors";

/** `code` is the city's full name, for example "Udaipur". It is the value stored on every record that belongs to the city. */
export interface City { code: string; name: string; legacyCode?: string; state: string; timezone: string; lat: number | null; lon: number | null; aliases: string[] | null }

let cache: { at: number; list: City[] } | null = null;
const TTL_MS = 30_000;

/** All cities, cached briefly so every page can show names without an extra query. */
/** "Bangalore, Bengaluru Urban" -> list. Other names official alerts use for the same place. */
const aliasList = (v: string) => [...new Set(v.split(/[,\n]/).map((x) => x.trim()).filter((x) => x.length >= 3 && x.length <= 40))].slice(0, 15);

export async function getCities(db: Db): Promise<City[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.list;
  const docs = await db.collection("cities").find().sort({ name: 1 }).toArray();
  const list = docs.map((c) => ({
    code: String(c.name), name: String(c.name), legacyCode: typeof c.legacyCode === "string" ? c.legacyCode : undefined, state: String(c.state ?? ""), timezone: String(c.timezone ?? "Asia/Kolkata"),
    lat: typeof c.lat === "number" ? c.lat : null, lon: typeof c.lon === "number" ? c.lon : null,
    aliases: Array.isArray(c.aliases) ? c.aliases.map(String) : null,
  }));
  cache = { at: Date.now(), list };
  return list;
}

/** The stored city value for whatever a caller sends: the full name in any capitals, or the old short code. Undefined when no such city exists. */
export async function resolveCityName(db: Db, input: string): Promise<string | undefined> {
  const v = input.trim().toLowerCase();
  if (!v) return undefined;
  const list = await getCities(db);
  return (list.find((c) => c.name.toLowerCase() === v) ?? list.find((c) => c.legacyCode?.toLowerCase() === v))?.code;
}

/** Roles that may add a city: the people who create city vibes and manage a city. */
export const CITY_ADDERS = ["RESEARCHER", "CITY_MANAGER", "SUPER_ADMIN"];

/** Adds a city. Map coordinates are optional (they only help match official alerts by location). The creator is given access to it. */
export async function createCity(db: Db, actor: Actor, input: { name: string; state: string; lat?: number | null; lon?: number | null; timezone?: string; aliases?: string }, now = new Date()) {
  if (!CITY_ADDERS.includes(actor.role)) throw new ForbiddenError("Your role can’t add a city");
  const name = input.name.trim(), state = input.state.trim();
  const errors: Record<string, string[]> = {};
  if (name.length < 2) errors.name = ["Enter the city name"];
  if (!state) errors.state = ["Enter the state"];
  const lat = input.lat ?? null, lon = input.lon ?? null;
  if ((lat === null) !== (lon === null)) errors.lat = ["Enter both latitude and longitude, or leave both empty"];
  else if (lat !== null && lon !== null) {
    if (!Number.isFinite(lat) || Math.abs(lat) > 90) errors.lat = ["Latitude must be between -90 and 90"];
    if (!Number.isFinite(lon) || Math.abs(lon) > 180) errors.lon = ["Longitude must be between -180 and 180"];
  }
  if (Object.keys(errors).length) throw new ValidationFailed(errors);
  if (await db.collection("cities").findOne({ name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } })) {
    throw new ValidationFailed({ name: ["This city already exists"] });
  }
  await db.collection("cities").insertOne({ name, state, country: "IN", timezone: input.timezone || "Asia/Kolkata", lat, lon, ...(input.aliases !== undefined ? { aliases: aliasList(input.aliases) } : {}), createdAt: now, createdBy: actor.id });
  await db.collection("feed_sources").updateMany({}, { $addToSet: { cityNames: name } });
  // Staff limited to certain cities get the new one too, otherwise they could not use it.
  if (actor.role !== "SUPER_ADMIN" && actor.cityNames.length > 0 && ObjectId.isValid(actor.id)) await db.collection("users").updateOne({ _id: new ObjectId(actor.id) }, { $addToSet: { cityNames: name } });
  cache = null;
  return name;
}

export async function updateCity(db: Db, actor: Actor, code: string, input: { name: string; state: string; lat?: number | null; lon?: number | null; aliases?: string }) {
  if (!["CITY_MANAGER", "SUPER_ADMIN"].includes(actor.role)) throw new ForbiddenError("Only a city manager or super admin can edit a city");
  const lat = input.lat ?? null, lon = input.lon ?? null;
  const errors: Record<string, string[]> = {};
    if (!input.state.trim()) errors.state = ["Enter the state"];
  if ((lat === null) !== (lon === null)) errors.lat = ["Enter both latitude and longitude, or leave both empty"];
  else if (lat !== null && lon !== null) {
    if (!Number.isFinite(lat) || Math.abs(lat) > 90) errors.lat = ["Latitude must be between -90 and 90"];
    if (!Number.isFinite(lon) || Math.abs(lon) > 180) errors.lon = ["Longitude must be between -180 and 180"];
  }
  if (Object.keys(errors).length) throw new ValidationFailed(errors);
  const r = await db.collection("cities").updateOne({ name: code }, { $set: { state: input.state.trim(), lat, lon, ...(input.aliases !== undefined ? { aliases: aliasList(input.aliases) } : {}) } });
  if (!r.matchedCount) throw new ValidationFailed({ city: ["City not found"] });
  cache = null;
}

/** A city can only be deleted while nothing refers to it. Otherwise the reasons are listed. */
export async function deleteCity(db: Db, actor: Actor, code: string) {
  if (actor.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can delete a city");
  const [items, people, shifts] = await Promise.all([
    db.collection("city_vibe_items").countDocuments({ cityName: code }),
    db.collection("users").countDocuments({ cityNames: code }),
    db.collection("assignments").countDocuments({ cityName: code }),
  ]);
  const used = [items && `${items} city vibe${items > 1 ? "s" : ""}`, people && `${people} staff account${people > 1 ? "s" : ""}`, shifts && `${shifts} shift assignment${shifts > 1 ? "s" : ""}`].filter(Boolean);
  if (used.length) throw new ValidationFailed({ city: [`This city is still used by ${used.join(", ")}. Remove or move those first.`] });
  await db.collection("cities").deleteOne({ name: code });
  await db.collection("feed_sources").updateMany({}, { $pull: { cityNames: code } } as never);
  cache = null;
}
