import type { Db, Document } from "mongodb";
import { getDb, getClient } from "../client";
import { ensureIndexes } from "../indexes";

/**
 * Brings an existing database up to the current layout. Safe to run again: every step checks first and does nothing when it is already done.
 *
 *  1. Collections renamed from city_pulse_* to city_vibe_* (documents and indexes are kept).
 *  2. Cities: the short code (UDR) is replaced by the full name (Udaipur) as the city's key. The old code is kept once as `legacyCode`.
 *  3. Every record that points at a city: `cityId` becomes `cityName` and `cityIds` becomes `cityNames`, holding the full name.
 *  4. Old indexes on the renamed fields are dropped; the new ones are created.
 */
const RENAMED: [from: string, to: string][] = [
  ["city_pulse_items", "city_vibe_items"],
  ["city_pulse_revisions", "city_vibe_revisions"],
];

/** Where a city value lives: the field it used to be in, the field it is in now, and whether it is a list. */
const CITY_FIELDS: { col: string; from: string; to: string; list?: boolean }[] = [
  { col: "city_vibe_items", from: "cityId", to: "cityName" },
  { col: "city_vibe_revisions", from: "content.cityId", to: "content.cityName" },
  { col: "users", from: "cityIds", to: "cityNames", list: true },
  { col: "feed_sources", from: "cityIds", to: "cityNames", list: true },
  { col: "assignments", from: "cityId", to: "cityName" },
  { col: "monitoring_logs", from: "cityId", to: "cityName" },
  { col: "inbox_records", from: "cityId", to: "cityName" },
  { col: "emergency_controls", from: "cityId", to: "cityName" },
  { col: "source_registry", from: "cityId", to: "cityName" },
];

async function renameCollections(db: Db) {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [from, to] of RENAMED) {
    if (!existing.has(from)) continue; // already renamed, or a fresh database
    if (existing.has(to)) {
      // Both names exist, usually because the new code started before this migration and created the new one. Only an EMPTY one is ever removed.
      const [oldN, newN] = [await db.collection(from).countDocuments(), await db.collection(to).countDocuments()];
      if (oldN === 0) { await db.collection(from).drop(); console.log(`removed the empty ${from}; ${to} already holds ${newN} documents`); continue; }
      if (newN === 0) { await db.collection(to).drop(); console.log(`removed the empty ${to}`); }
      else throw new Error(`Both "${from}" (${oldN} documents) and "${to}" (${newN} documents) hold data in ${db.databaseName}. Nothing was changed. Decide which to keep, then run this again.`);
    }
    const before = await db.collection(from).countDocuments();
    await db.collection(from).rename(to);
    const after = await db.collection(to).countDocuments();
    if (before !== after) throw new Error(`Count changed while renaming ${from}: ${before} before, ${after} after.`);
    console.log(`renamed ${from} -> ${to} (${after} documents)`);
  }
}

/** code -> full name. Cities converted by an earlier, interrupted run still carry `legacyCode`, so the mapping is never lost. */
async function migrateCities(db: Db): Promise<Map<string, string>> {
  const cities = db.collection("cities");
  if (!(await db.listCollections({ name: "cities" }, { nameOnly: true }).toArray()).length) return new Map(); // a brand-new database has nothing to convert
  // The unique index on the old code must go first, otherwise removing the code from a second city would clash on "no code".
  const stale = (await cities.indexes()).find((i) => i.key && "code" in i.key);
  if (stale?.name) await cities.dropIndex(stale.name);
  const map = new Map<string, string>();
  for (const c of await cities.find({ $or: [{ code: { $exists: true } }, { legacyCode: { $exists: true } }] }).toArray()) {
    const code = String(c.code ?? c.legacyCode);
    map.set(code, String(c.name));
    if (c.code !== undefined) await cities.updateOne({ _id: c._id }, { $set: { legacyCode: code }, $unset: { code: "" } });
  }
  if (map.size) console.log(`cities: ${map.size} keyed by full name (${[...map].map(([k, v]) => `${k}->${v}`).join(", ")})`);
  return map;
}

async function migrateCityFields(db: Db, codeToName: Map<string, string>) {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const branches = (input: unknown) => ({ $switch: { branches: [...codeToName].map(([code, name]) => ({ case: { $eq: [input, code] }, then: name })), default: input } });
  for (const f of CITY_FIELDS) {
    if (!existing.has(f.col)) continue;
    const col = db.collection(f.col);
    const filter: Document = { [f.from]: { $exists: true } };
    // Nothing to map (a new database, or no city ever had a short code): just rename the field and keep the value.
    if (!codeToName.size) { const r0 = await col.updateMany(filter, { $rename: { [f.from]: f.to } }); if (r0.modifiedCount) console.log(`${f.col}: ${f.from} -> ${f.to} on ${r0.modifiedCount} documents`); continue; }
    const src = `$${f.from}`;
    const value: Document = f.list ? { $map: { input: { $ifNull: [src, []] }, as: "c", in: branches("$$c") } } : branches(src);
    // `content.cityId` is nested: set the new key inside `content`, then remove the old one.
    const pipeline: Document[] = f.from.includes(".")
      ? [{ $set: { content: { $mergeObjects: ["$content", { [f.to.split(".")[1]!]: value }] } } }, { $unset: f.from }]
      : [{ $set: { [f.to]: value } }, { $unset: f.from }];
    const r = await col.updateMany(filter, pipeline);
    if (r.modifiedCount) console.log(`${f.col}: ${f.from} -> ${f.to} on ${r.modifiedCount} documents`);
  }
}

/** Indexes that still use an old field name are useless now; drop them so the new ones replace them. */
async function dropStaleIndexes(db: Db) {
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    for (const ix of await db.collection(name).indexes()) {
      const keys = Object.keys(ix.key ?? {});
      if (ix.name && ix.name !== "_id_" && keys.some((k) => /(^|\.)cityIds?$/.test(k))) { await db.collection(name).dropIndex(ix.name); console.log(`dropped old index ${name}.${ix.name}`); }
    }
  }
}

const db = await getDb();
try {
  await renameCollections(db);
  const map = await migrateCities(db);
  await migrateCityFields(db, map);
  await dropStaleIndexes(db);
  await ensureIndexes(db);
  console.log("done on", db.databaseName);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await (await getClient()).close();
}
