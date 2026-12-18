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
  { col: "inbox_records", from: "cityId", to: "cityName" },
  { col: "emergency_controls", from: "cityId", to: "cityName" },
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

/** Language, the reference ID and the action text are no longer part of the system. Remove the stored values (safe to repeat). */
async function removeLanguage(db: Db) {
  const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  if (names.has("city_vibe_revisions")) {
    const r = await db.collection("city_vibe_revisions").updateMany({ $or: [{ "content.language": { $exists: true } }, { "content.externalRef": { $exists: true } }, { "content.actionText": { $exists: true } }, { "content.audience": { $exists: true } }, { "content.timezone": { $exists: true } }, { "content.evidence": { $exists: true } }, { "content.entryMode": { $exists: true } }] }, { $unset: { "content.evidence": "", "content.entryMode": "", "content.language": "", "content.externalRef": "", "content.actionText": "", "content.audience": "", "content.timezone": "" } });
    if (r.modifiedCount) console.log(`removed language, reference ID, action text, audience, timezone and evidence from ${r.modifiedCount} revisions`);
    await db.collection("city_vibe_revisions").updateMany({ "content.categoryCode": "EVENTS", $or: [{ "content.details.entry_crowd_access_status": { $exists: true } }, { "content.details.official_or_ticket_link": { $exists: true } }] }, { $unset: { "content.details.entry_crowd_access_status": "", "content.details.official_or_ticket_link": "" } });
  }
  // Sales no longer has "Terms & eligible stores/products" or "Offer link". Drop them from saved data and from any customised category fields.
  if (names.has("city_vibe_revisions")) await db.collection("city_vibe_revisions").updateMany({ "content.categoryCode": "SALES", $or: [{ "content.details.offer_link": { $exists: true } }, { "content.details.terms_eligible_stores_products": { $exists: true } }] }, { $unset: { "content.details.offer_link": "", "content.details.terms_eligible_stores_products": "" } });
  if (names.has("catalog_categories")) await db.collection("catalog_categories").updateMany({ "fields.key": { $in: ["offer_link", "terms_eligible_stores_products"] } }, { $pull: { fields: { key: { $in: ["offer_link", "terms_eligible_stores_products"] } } } } as never);
  // Traffic no longer has Direction, Affected vehicles, Alternate access or Supported delay estimate.
  if (names.has("city_vibe_revisions")) await db.collection("city_vibe_revisions").updateMany({ "content.categoryCode": "TRAFFIC", $or: [{"content.details.direction":{"$exists":true}},{"content.details.affectedVehicles":{"$exists":true}},{"content.details.alternateAccess":{"$exists":true}},{"content.details.delayEstimate":{"$exists":true}}] }, { $unset: {"content.details.direction":"","content.details.affectedVehicles":"","content.details.alternateAccess":"","content.details.delayEstimate":""} });
  if (names.has("catalog_categories")) await db.collection("catalog_categories").updateMany({ "fields.key": { $in: ["direction","affectedVehicles","alternateAccess","delayEstimate"] } }, { $pull: { fields: { key: { $in: ["direction","affectedVehicles","alternateAccess","delayEstimate"] } } } } as never);
  // Weather, Civic, Security and News have no extra details any more.
  if (names.has("city_vibe_revisions")) await db.collection("city_vibe_revisions").updateMany({ "content.categoryCode": { $in: ["WEATHER", "CIVIC", "SECURITY", "NEWS"] }, "content.details": { $exists: true, $ne: {} } }, { $set: { "content.details": {} } });
  if (names.has("catalog_categories")) await db.collection("catalog_categories").updateMany({ code: { $in: ["WEATHER", "CIVIC", "SECURITY", "NEWS"] }, fields: { $exists: true } }, { $set: { fields: [] } });
  // Transit no longer has Operator, Confirmed revised timing or Alternative.
  if (names.has("city_vibe_revisions")) await db.collection("city_vibe_revisions").updateMany({ "content.categoryCode": "TRANSIT", $or: [{"content.details.operator":{"$exists":true}},{"content.details.confirmed_revised_timing":{"$exists":true}},{"content.details.alternative":{"$exists":true}}] }, { $unset: {"content.details.operator":"","content.details.confirmed_revised_timing":"","content.details.alternative":""} });
  if (names.has("catalog_categories")) await db.collection("catalog_categories").updateMany({ "fields.key": { $in: ["operator","confirmed_revised_timing","alternative"] } }, { $pull: { fields: { key: { $in: ["operator","confirmed_revised_timing","alternative"] } } } } as never);
  if (names.has("cities")) await db.collection("cities").updateMany({ timezone: { $exists: true } }, { $unset: { timezone: "" } });
  // Imported rows whose city vibe was deleted still blocked a re-import as "duplicate". Free them.
  if (names.has("import_records") && names.has("city_vibe_items")) {
    const live = new Set((await db.collection("city_vibe_items").find({}, { projection: { _id: 1 } }).toArray()).map((d) => String(d._id)));
    const orphans = (await db.collection("import_records").find({}, { projection: { itemId: 1 } }).toArray()).filter((r) => !r.itemId || !live.has(String(r.itemId))).map((r) => r._id);
    if (orphans.length) { await db.collection("import_records").deleteMany({ _id: { $in: orphans } }); console.log(`freed ${orphans.length} import records of deleted city vibes`); }
  }
  if (names.has("category_policies")) await db.collection("category_policies").updateMany({ expiry: "SOURCE_EXPIRY" }, { $set: { expiry: "REVIEW_DEADLINE" } });
  if (names.has("app_settings")) await db.collection("app_settings").updateMany({ languages: { $exists: true } }, { $unset: { languages: "" } });
}

const db = await getDb();
try {
  await renameCollections(db);
  const map = await migrateCities(db);
  await migrateCityFields(db, map);
  await dropStaleIndexes(db);
  await removeLanguage(db);
  await ensureIndexes(db);
  console.log("done on", db.databaseName);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await (await getClient()).close();
}
