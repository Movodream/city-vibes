import "server-only";
import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import type { StaffUser } from "./session";

export const ACTION_TEXT: Record<string, string> = {
  create: "Created the draft", edit: "Edited the draft", submit: "Sent for verification", verify: "Verified the city vibe", verify_failed: "Marked verification as failed",
  return: "Returned for changes", reject: "Rejected", approve: "Approved and scheduled", pause: "Paused", resume: "Resumed", resolve: "Marked as resolved", withdraw: "Withdrew from the app", delete: "Deleted the city vibe", bulk_delete: "Deleted several city vibes at once",
};

export interface HistoryRow { id: string; at: Date; action: string; reason?: string; actor: string; itemId: string; publicId: string; title: string; bulk?: { publicId: string; title: string; cityName: string; steps: { action: string; at: Date; by: string }[] }[] }

export interface HistoryFilter { action?: string; city?: string; from?: string; to?: string; q?: string }
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const day = (d: string, end: boolean) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T${end ? "23:59:59.999" : "00:00:00"}+05:30`) : null;

async function historyQuery(db: Db, user: StaffUser, f: HistoryFilter) {
  const q: Record<string, unknown> = {};
  if (f.action && ACTION_TEXT[f.action]) q.action = f.action;
  const own = user.role !== "SUPER_ADMIN" && user.cityNames.length > 0 ? user.cityNames : null;
  if (f.city && own && !own.includes(f.city)) return { _id: { $exists: false } }; // not a city this person may see
  const cityScope = f.city ? { cityName: f.city } : own ? { cityName: { $in: own } } : null;
  const and: Record<string, unknown>[] = [];
  if (cityScope) { const ids = await db.collection("city_vibe_items").find(cityScope, { projection: { _id: 1 } }).toArray(); and.push({ $or: [{ itemId: { $in: ids.map((i) => i._id) } }, f.city ? { cityNames: f.city } : { action: "bulk_delete", cityNames: { $not: { $elemMatch: { $nin: own! } } } }] }); }
  const from = f.from ? day(f.from, false) : null, to = f.to ? day(f.to, true) : null;
  if (from || to) and.push({ createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } });
  const term = (f.q ?? "").trim();
  if (term) {
    const re = new RegExp(esc(term), "i");
    const [byId, byTitle] = await Promise.all([
      db.collection("city_vibe_items").find({ publicId: re }, { projection: { _id: 1 } }).limit(500).toArray(),
      db.collection("city_vibe_revisions").find({ "content.title": re }, { projection: { itemId: 1 } }).limit(500).toArray(),
    ]);
    and.push({ $or: [{ reason: re }, { itemId: { $in: [...byId.map((i) => i._id), ...byTitle.map((r) => r.itemId)] } }] });
  }
  if (and.length) q.$and = and;
  return q;
}
export async function historyCount(db: Db, user: StaffUser, f: HistoryFilter) { return db.collection("audit_logs").countDocuments(await historyQuery(db, user, f)); }

/** Audit entries newest first, limited to the cities the user may see. Returns one page and the total. */
export async function loadHistory(db: Db, user: StaffUser, opts: HistoryFilter & { page?: number; size?: number }): Promise<{ rows: HistoryRow[]; total: number }> {
  const size = opts.size ?? 25;
  const q = await historyQuery(db, user, opts);
  const col = db.collection("audit_logs");
  const total = await col.countDocuments(q);
  const logs = await col.find(q).sort({ createdAt: -1, _id: -1 }).skip(((opts.page ?? 1) - 1) * size).limit(size).toArray();
  const itemIds = [...new Set(logs.map((l) => String(l.itemId)))].filter(ObjectId.isValid).map((i) => new ObjectId(i));
  const revIds = logs.map((l) => l.revisionId).filter(Boolean);
  const actorIds = [...new Set(logs.map((l) => String(l.actor)))].filter(ObjectId.isValid);
  const [itemDocs, revDocs, userDocs] = await Promise.all([
    db.collection("city_vibe_items").find({ _id: { $in: itemIds } }).toArray(),
    db.collection("city_vibe_revisions").find({ _id: { $in: revIds } }, { projection: { "content.title": 1 } }).toArray(),
    db.collection("users").find({ _id: { $in: actorIds.map((i) => new ObjectId(i)) } }, { projection: { name: 1 } }).toArray(),
  ]);
  const items = new Map(itemDocs.map((i) => [String(i._id), i]));
  const titles = new Map(revDocs.map((r) => [String(r._id), String((r.content as { title?: string })?.title ?? "")]));
  const names = new Map(userDocs.map((u) => [String(u._id), String(u.name)]));
  const rows = logs.map((l) => {
    const item = items.get(String(l.itemId));
    return { id: String(l._id), at: l.createdAt as Date, action: String(l.action), reason: l.reason ? String(l.reason) : undefined, actor: names.get(String(l.actor)) ?? "System", itemId: l.itemId ? String(l.itemId) : "", publicId: l.action === "bulk_delete" ? `${l.count ?? (l.items ?? []).length} city vibes` : String(item?.publicId ?? "—"), title: titles.get(String(l.revisionId)) ?? "",
      bulk: l.action === "bulk_delete" ? ((l.items ?? []) as { publicId: string; title: string; cityName: string; history?: { action: string; at: Date; by: string }[] }[]).map((i) => ({ publicId: String(i.publicId), title: String(i.title), cityName: String(i.cityName), steps: (i.history ?? []).map((h) => ({ action: String(h.action), at: new Date(h.at), by: String(h.by) })) })) : undefined };
  });
  return { rows, total };
}
