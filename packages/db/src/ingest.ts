import { ObjectId, type Db } from "mongodb";
import { parseFeedList, parseCap, pointInPolygons, capToDraft, capSubtype, type CapAlert } from "@cv/domain";
import { createDraft, editDraft, submit, resolve } from "./services";
import { getPolicy } from "./policies";
import { ForbiddenError, NotFoundError, type Actor } from "./errors";

export interface FeedSourceDoc {
  _id: ObjectId; key: string; name: string; kind: "CAP_RSS"; url: string; categoryCode: string; cityNames: string[];
  pollMinutes: number; active: boolean; autoDraft: boolean; seen: string[];
  lastFetchedAt: Date | null; lastSuccessAt: Date | null; lastSourceUpdatedAt: Date | null;
  fetchStatus: "NEVER" | "OK" | "FAILED"; lastError: string | null; leaseUntil: Date | null; createdAt: Date;
}
export type InboxState = "NEW" | "DRAFTED" | "DISMISSED" | "CANCELLED";
export interface InboxDoc {
  _id: ObjectId; sourceId: ObjectId; sourceName: string; externalId: string; cityName: string; state: InboxState;
  matchedBy: "NAME" | "POLYGON"; cap: CapAlert; capUrl: string; versions: number;
  itemId: ObjectId | null; publicId: string | null; note: string | null; createdAt: Date; updatedAt: Date;
}

const sources = (db: Db) => db.collection<FeedSourceDoc>("feed_sources");
const inbox = (db: Db) => db.collection<InboxDoc>("inbox_records");
const UA = "CityVibe-Ingest/1.0 (official alert reader)";
const MAX_SEEN = 600;

export async function ensureIngestIndexes(db: Db) {
  await Promise.all([
    sources(db).createIndex({ key: 1 }, { unique: true }),
    sources(db).createIndex({ active: 1, lastFetchedAt: 1 }),
    inbox(db).createIndex({ sourceId: 1, externalId: 1, cityName: 1 }, { unique: true }),
    inbox(db).createIndex({ state: 1, updatedAt: -1 }),
    inbox(db).createIndex({ cityName: 1, updatedAt: -1 }),
    inbox(db).createIndex({ cityName: 1, state: 1, updatedAt: -1 }),
  ]);
}

export async function seedFeedSources(db: Db, now = new Date()) {
  await sources(db).updateOne({ key: "ndma-sachet-india" }, { $setOnInsert: {
    key: "ndma-sachet-india", name: "NDMA SACHET (all India)", kind: "CAP_RSS", url: "https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml",
    categoryCode: "WEATHER", cityNames: ["AMR"], pollMinutes: 10, active: true, autoDraft: true, seen: [],
    lastFetchedAt: null, lastSuccessAt: null, lastSourceUpdatedAt: null, fetchStatus: "NEVER", lastError: null, leaseUntil: null, createdAt: now,
  } }, { upsert: true });
}

/** The account that owns automated drafts. It cannot sign in; a person must still verify and approve. */
async function systemActor(db: Db, cityName: string, now: Date): Promise<Actor> {
  const email = "automation@system.local";
  const r = await db.collection("users").findOneAndUpdate({ email }, { $setOnInsert: { email, name: "NDMA SACHET (automated)", role: "RESEARCHER", cityNames: [], active: false, system: true, createdAt: now } }, { upsert: true, returnDocument: "after" });
  return { id: String(r!._id), role: "RESEARCHER", cityNames: [cityName] };
}

async function getText(url: string, timeoutMs = 20_000): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${new URL(url).pathname}`);
  return r.text();
}

interface City { code: string; name: string; state?: string; tz: string; lat?: number; lon?: number; aliases?: string[] | null }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Other names official alerts use for the same place. */
const ALIASES: Record<string, string[]> = {
  bengaluru: ["Bangalore", "Bengaluru Urban", "Bengaluru Rural", "Bengalooru"], mumbai: ["Bombay", "Mumbai Suburban", "Mumbai City", "Greater Mumbai"],
  chennai: ["Madras"], delhi: ["New Delhi", "NCT of Delhi", "National Capital Territory"], hyderabad: ["Secunderabad", "Greater Hyderabad"],
  pune: ["Poona", "Pimpri"], ahmedabad: ["Amdavad"],
  goa: ["North Goa", "South Goa", "Panaji", "Panjim"],
};
/** Alias list used when a city has none saved yet, so cities set up earlier keep working. */
export const defaultCityAliases = (name: string) => ALIASES[name.toLowerCase()] ?? [];
export const cityNames = (name: string, aliases?: string[] | null) => [name, ...(aliases ?? defaultCityAliases(name))];

/** Is this alert for the city? Names in the text first; otherwise the state-level polygon, fetched only for that state's alerts. */
export async function relevance(a: CapAlert, c: City, fetchText: typeof getText): Promise<"NAME" | "POLYGON" | null> {
  const text = `${a.headline} ${a.description} ${a.areaDesc}`;
  if (cityNames(c.name, c.aliases).some((n) => new RegExp(`\\b${esc(n)}\\b`, "i").test(text))) return "NAME";
  const inState = c.state && (new RegExp(esc(c.state), "i").test(a.areaDesc) || new RegExp(`^${esc(c.state.replace(/\s+/g, "-"))}-`, "i").test(a.sender));
  if (inState && a.polygonUrl && c.lat != null && c.lon != null) {
    try { if (pointInPolygons(c.lat, c.lon, await fetchText(a.polygonUrl, 30_000))) return "POLYGON"; } catch { /* a missing polygon means "not proven relevant" */ }
  }
  return null;
}

export interface PollResult { fetched: number; relevant: number; drafted: number; updated: number; cancelled: number; error?: string }

export async function pollSource(db: Db, src: FeedSourceDoc, now = new Date(), fetchText: typeof getText = getText): Promise<PollResult> {
  const out: PollResult = { fetched: 0, relevant: 0, drafted: 0, updated: 0, cancelled: 0 };
  try {
    const entries = parseFeedList(await fetchText(src.url));
    if (!entries.length) throw new Error("Feed layout not recognised: no alerts found");
    const key = (e: { id: string; publishedAt: Date | null }) => `${e.id}|${e.publishedAt?.toISOString() ?? ""}`;
    const seen = new Set(src.seen);
    const fresh = entries.filter((e) => !seen.has(key(e)));
    const cities = (await db.collection("cities").find({ name: { $in: src.cityNames } }).toArray()).map((c): City => ({
      code: String(c.name), name: String(c.name), state: c.state ? String(c.state) : undefined, tz: String(c.timezone ?? "Asia/Kolkata"), lat: c.lat as number | undefined, lon: c.lon as number | undefined, aliases: Array.isArray(c.aliases) ? c.aliases.map(String) : null,
    }));
    const policy = await getPolicy(db, src.categoryCode);

    let next = 0;
    const worker = async () => {
      while (next < fresh.length) {
        const e = fresh[next++]!;
        out.fetched++;
        const a = parseCap(await fetchText(e.url));
        if (!a || a.status !== "Actual" || a.scope !== "Public") continue;
        for (const city of cities) {
          const how = await relevance(a, city, fetchText);
          if (!how) continue;
          out.relevant++;
          await upsertRecord(db, src, city, a, e.url, how, policy.freshnessMinutes, now, out);
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);

    const newest = entries.map((e) => e.publishedAt).filter((d): d is Date => !!d).sort((x, y) => y.getTime() - x.getTime())[0] ?? null;
    await sources(db).updateOne({ _id: src._id }, { $set: {
      lastFetchedAt: now, lastSuccessAt: now, lastSourceUpdatedAt: newest, fetchStatus: "OK", lastError: null,
      seen: [...entries.map(key), ...src.seen].slice(0, MAX_SEEN),
    } });
  } catch (err) {
    // A failed fetch never refreshes anything: existing items keep their own expiry and review deadlines.
    out.error = (err as Error).message;
    await sources(db).updateOne({ _id: src._id }, { $set: { lastFetchedAt: now, fetchStatus: "FAILED", lastError: out.error.slice(0, 300) } });
  }
  return out;
}

async function upsertRecord(db: Db, src: FeedSourceDoc, city: City, a: CapAlert, capUrl: string, how: "NAME" | "POLYGON", freshness: number, now: Date, out: PollResult) {
  const cur = await inbox(db).findOne({ sourceId: src._id, externalId: a.stem, cityName: city.code });
  if (cur && cur.cap.sent >= a.sent) return; // an older or repeated version

  const cancelled = a.msgType === "Cancel";
  if (!cur) {
    const doc: InboxDoc = { _id: new ObjectId(), sourceId: src._id, sourceName: src.name, externalId: a.stem, cityName: city.code, state: cancelled ? "CANCELLED" : "NEW", matchedBy: how, cap: a, capUrl, versions: 1, itemId: null, publicId: null, note: null, createdAt: now, updatedAt: now };
    await inbox(db).insertOne(doc);
    if (!cancelled && src.autoDraft) await draftFor(db, doc, city, freshness, now, out);
    return;
  }
  // A newer version of an alert we already hold: keep one record, one item.
  await inbox(db).updateOne({ _id: cur._id }, { $set: { cap: a, capUrl, matchedBy: how, updatedAt: now, ...(cancelled ? { state: "CANCELLED" as const, note: "The source cancelled this alert." } : {}) }, $inc: { versions: 1 } });
  out.updated++;
  if (cancelled) { out.cancelled++; if (cur.itemId) await withdrawForCancel(db, cur, now); return; }
  const updated: InboxDoc = { ...cur, cap: a, capUrl, versions: cur.versions + 1 };
  if (cur.itemId) await redraftFor(db, updated, city, freshness, now);
  else if (cur.state === "NEW" && src.autoDraft) await draftFor(db, updated, city, freshness, now, out);
}

/** The issuing authority cancelled the warning: a live item is resolved at once, an unpublished one is flagged so nobody approves it. */
async function withdrawForCancel(db: Db, rec: InboxDoc, now: Date) {
  const item = await db.collection("city_vibe_items").findOne({ _id: rec.itemId! });
  if (!item) return;
  const live = item.publishedRevisionId && !["RESOLVED", "CANCELLED"].includes((item.liveControl as { incidentStatus: string }).incidentStatus);
  try {
    if (live) {
      // An authoritative cancellation acts as the issuer; it is recorded in the item's history with this reason.
      await resolve(db, { id: String((await systemActor(db, rec.cityName, now)).id), role: "SUPER_ADMIN", cityNames: [] }, String(item._id), item.lockVersion as number, "Cancelled by the issuing authority (NDMA SACHET)", now);
      await inbox(db).updateOne({ _id: rec._id }, { $set: { note: "Cancelled by the source: the live alert was withdrawn." } });
    } else {
      await inbox(db).updateOne({ _id: rec._id }, { $set: { note: "Cancelled by the source: do not approve this item." } });
    }
  } catch (e) { await inbox(db).updateOne({ _id: rec._id }, { $set: { note: `Cancelled by the source, but the live alert could not be withdrawn: ${(e as Error).message}`.slice(0, 300) } }); }
}

async function draftFor(db: Db, rec: InboxDoc, city: City, freshness: number, now: Date, out: PollResult) {
  const content = capToDraft(rec.cap, city, rec.capUrl, now, freshness);
  if (!content) {
    // Expired before we saw it: keep it as a record, but it needs nobody's decision.
    const expired = !rec.cap.expires || rec.cap.expires <= now;
    await inbox(db).updateOne({ _id: rec._id }, { $set: expired ? { state: "DISMISSED", note: "Already expired when received." } : { note: capSubtype(rec.cap.event) ? "Not drafted automatically." : "Event type needs a person to decide." } });
    return;
  }
  try {
    const actor = await systemActor(db, city.code, now);
    const d = await createDraft(db, actor, content, now);
    await submit(db, actor, d.id, d.lockVersion, now);
    await inbox(db).updateOne({ _id: rec._id }, { $set: { state: "DRAFTED", itemId: new ObjectId(d.id), publicId: d.publicId, note: null } });
    out.drafted++;
  } catch (e) { await inbox(db).updateOne({ _id: rec._id }, { $set: { note: `Draft failed: ${(e as Error).message}`.slice(0, 300) } }); }
}

/** An amended warning updates the existing item (a new revision for a person to approve), never a duplicate. */
async function redraftFor(db: Db, rec: InboxDoc, city: City, freshness: number, now: Date) {
  const content = capToDraft(rec.cap, city, rec.capUrl, now, freshness);
  if (!content || !rec.itemId) return;
  try {
    const actor = await systemActor(db, city.code, now);
    const item = await db.collection("city_vibe_items").findOne({ _id: rec.itemId });
    if (!item) return;
    const { lockVersion } = await editDraft(db, actor, String(rec.itemId), item.lockVersion as number, content, now);
    await submit(db, actor, String(rec.itemId), lockVersion, now);
    await inbox(db).updateOne({ _id: rec._id }, { $set: { note: "Updated by the source: the amended version is waiting for review." } });
  } catch (e) { await inbox(db).updateOne({ _id: rec._id }, { $set: { note: `Source update not applied: ${(e as Error).message}`.slice(0, 300) } }); }
}

/** Worker entry: poll each source that is due, one worker at a time per source (lease). */
export async function pollDueSources(db: Db, now = new Date(), leaseMs = 120_000) {
  const results: Record<string, PollResult> = {};
  for (;;) {
    const src = await sources(db).findOneAndUpdate(
      { active: true, $and: [{ $or: [{ lastFetchedAt: null }, { $expr: { $lte: [{ $add: ["$lastFetchedAt", { $multiply: ["$pollMinutes", 60_000] }] }, now] } }] }, { $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] }] },
      { $set: { leaseUntil: new Date(now.getTime() + leaseMs) } }, { returnDocument: "after" });
    if (!src) break;
    results[src.key] = await pollSource(db, src, now);
    await sources(db).updateOne({ _id: src._id }, { $set: { leaseUntil: null } });
  }
  return results;
}

// ---------- admin reads and actions ----------
export const listFeedSources = (db: Db) => sources(db).find().sort({ name: 1 }).toArray();
export async function listInbox(db: Db, actor: Actor, opts: { state?: InboxState; cityName?: string; severity?: string; q?: string; skip?: number; limit?: number } = {}) {
  const q: Record<string, unknown> = {};
  if (opts.state) q.state = opts.state;
  if (opts.severity) q["cap.severity"] = opts.severity;
  const own = actor.role !== "SUPER_ADMIN" && actor.cityNames.length ? actor.cityNames : null;
  if (opts.cityName) q.cityName = own && !own.includes(opts.cityName) ? { $in: [] } : opts.cityName;
  else if (own) q.cityName = { $in: own };
  const term = (opts.q ?? "").trim();
  if (term) { const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); q.$or = [{ "cap.event": re }, { "cap.headline": re }, { "cap.areaDesc": re }, { sourceName: re }]; }
  const [rows, total] = await Promise.all([inbox(db).find(q).sort({ updatedAt: -1, _id: -1 }).skip(opts.skip ?? 0).limit(opts.limit ?? 25).toArray(), inbox(db).countDocuments(q)]);
  return { rows, total };
}
export const countInbox = (db: Db, actor: Actor) => inbox(db).countDocuments({ state: "NEW", ...(actor.role !== "SUPER_ADMIN" && actor.cityNames.length ? { cityName: { $in: actor.cityNames } } : {}) });

const canTriage = (a: Actor) => ["RESEARCHER", "CITY_MANAGER", "SUPER_ADMIN"].includes(a.role);
export async function dismissRecord(db: Db, actor: Actor, id: string, now = new Date()) {
  if (!canTriage(actor)) throw new ForbiddenError("Your role cannot triage the inbox");
  const r = await inbox(db).updateOne({ _id: new ObjectId(id), state: "NEW" }, { $set: { state: "DISMISSED", updatedAt: now } });
  if (!r.matchedCount) throw new NotFoundError("Record not found or already handled");
}
export async function draftFromRecord(db: Db, actor: Actor, id: string, now = new Date()) {
  if (!canTriage(actor)) throw new ForbiddenError("Your role cannot triage the inbox");
  const rec = await inbox(db).findOne({ _id: new ObjectId(id) });
  if (!rec || rec.state !== "NEW") throw new NotFoundError("Record not found or already handled");
  const c = await db.collection("cities").findOne({ name: rec.cityName });
  const city: City = { code: rec.cityName, name: String(c?.name ?? rec.cityName), tz: String(c?.timezone ?? "Asia/Kolkata") };
  const content = capToDraft(rec.cap, city, rec.capUrl, now, (await getPolicy(db, "WEATHER")).freshnessMinutes);
  if (!content) throw new NotFoundError("This event type cannot be turned into a draft automatically");
  const d = await createDraft(db, actor, content, now);
  await inbox(db).updateOne({ _id: rec._id }, { $set: { state: "DRAFTED", itemId: new ObjectId(d.id), publicId: d.publicId, updatedAt: now } });
  return d;
}
