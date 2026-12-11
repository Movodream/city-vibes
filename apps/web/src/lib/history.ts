import "server-only";
import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import type { StaffUser } from "./session";

export const ACTION_TEXT: Record<string, string> = {
  create: "Created the draft", edit: "Edited the draft", submit: "Sent for verification", verify: "Verified the evidence", verify_failed: "Marked verification as failed",
  return: "Returned for changes", reject: "Rejected", approve: "Approved and scheduled", pause: "Paused", resume: "Resumed", resolve: "Marked as resolved", withdraw: "Withdrew from the app",
};

export interface HistoryRow { id: string; at: Date; action: string; reason?: string; actor: string; itemId: string; publicId: string; title: string }

/** Audit entries newest first, limited to the cities the user may see. `before` pages backwards. */
export async function loadHistory(db: Db, user: StaffUser, opts: { action?: string; before?: Date; limit?: number }): Promise<{ rows: HistoryRow[]; next: Date | null }> {
  const limit = opts.limit ?? 50;
  const q: Record<string, unknown> = {};
  if (opts.action && ACTION_TEXT[opts.action]) q.action = opts.action;
  if (opts.before) q.createdAt = { $lt: opts.before };
  const scoped = user.role !== "SUPER_ADMIN" && user.cityIds.length > 0;
  // Over-fetch when scoped so filtering by city still fills a page.
  const logs = await db.collection("audit_logs").find(q).sort({ createdAt: -1 }).limit(scoped ? limit * 4 : limit + 1).toArray();
  const itemIds = [...new Set(logs.map((l) => String(l.itemId)))].map((i) => new ObjectId(i));
  const revIds = logs.map((l) => l.revisionId).filter(Boolean);
  const actorIds = [...new Set(logs.map((l) => String(l.actor)))].filter(ObjectId.isValid);
  // Three independent lookups: run them together.
  const [itemDocs, revDocs, userDocs] = await Promise.all([
    db.collection("city_pulse_items").find({ _id: { $in: itemIds } }).toArray(),
    db.collection("city_pulse_revisions").find({ _id: { $in: revIds } }, { projection: { "content.title": 1 } }).toArray(),
    db.collection("users").find({ _id: { $in: actorIds.map((i) => new ObjectId(i)) } }, { projection: { name: 1 } }).toArray(),
  ]);
  const items = new Map(itemDocs.map((i) => [String(i._id), i]));
  const titles = new Map(revDocs.map((r) => [String(r._id), String((r.content as { title?: string })?.title ?? "")]));
  const names = new Map(userDocs.map((u) => [String(u._id), String(u.name)]));

  let rows = logs.map((l) => {
    const item = items.get(String(l.itemId));
    return { id: String(l._id), at: l.createdAt as Date, action: String(l.action), reason: l.reason ? String(l.reason) : undefined, actor: names.get(String(l.actor)) ?? "System", itemId: String(l.itemId), publicId: item ? String(item.publicId) : "—", title: titles.get(String(l.revisionId)) || "Untitled draft", cityId: item?.cityId as string | undefined };
  });
  if (scoped) rows = rows.filter((r) => r.cityId && user.cityIds.includes(r.cityId));
  const page = rows.slice(0, limit);
  return { rows: page.map((r) => { const { cityId, ...rest } = r; void cityId; return rest; }), next: rows.length > limit || (!scoped && logs.length > limit) ? page[page.length - 1]?.at ?? null : null };
}
