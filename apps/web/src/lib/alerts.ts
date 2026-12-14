import "server-only";
import type { Db } from "mongodb";
import { notFound } from "next/navigation";
import { getItemDetail, NotFoundError, ForbiddenError } from "@cv/db";
import type { RevisionContent } from "@cv/domain";
import type { ItemDoc, RevisionDoc } from "@cv/db";
import type { StaffUser } from "./session";
import { statusOf, type Status } from "./status";

export interface AlertRow {
  item: ItemDoc; draft: RevisionDoc; published?: RevisionDoc;
  shown: Partial<RevisionContent>; status: Status;
}

export interface AlertFilter { cityName?: string; categoryCode?: string; q?: string; /** Only city vibes still in play: live or scheduled, or waiting in the workflow. Leaves out rejected, resolved and withdrawn ones. */ open?: boolean }
export type AlertRows = AlertRow[] & { capped: boolean };
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The newest city vibes the user may see, each with its proposed and published revision and a derived status.
 *  City, category and search filters run in the database before the limit, so older city vibes stay reachable. `capped` says the limit was hit. */
export async function loadAlertRows(db: Db, user: StaffUser, now = new Date(), limit = 200, f: AlertFilter = {}): Promise<AlertRows> {
  const own = user.role !== "SUPER_ADMIN" && user.cityNames.length > 0 ? user.cityNames : null;
  const match: Record<string, unknown> = {};
  if (f.cityName) match.cityName = own && !own.includes(f.cityName) ? { $in: [] } : f.cityName;
  else if (own) match.cityName = { $in: own };
  if (f.categoryCode) match.categoryCode = f.categoryCode;
  const term = (f.q ?? "").trim();
  if (term) {
    const re = new RegExp(esc(term), "i");
    const [byId, byTitle] = await Promise.all([
      db.collection("city_vibe_items").find({ ...match, publicId: re }, { projection: { _id: 1 } }).limit(500).toArray(),
      db.collection("city_vibe_revisions").find({ "content.title": re }, { projection: { itemId: 1 } }).limit(500).toArray(),
    ]);
    match._id = { $in: [...byId.map((i) => i._id), ...byTitle.map((r) => r.itemId)] };
  }
  if (f.open) {
    const waiting = await db.collection("city_vibe_revisions").distinct("itemId", { approvalState: { $in: ["DRAFT", "REVIEW", "RETURNED"] } });
    match.$or = [
      { publishedRevisionId: { $ne: null }, "liveControl.withdrawn": false, "liveControl.incidentStatus": { $nin: ["RESOLVED", "CANCELLED"] } },
      { _id: { $in: waiting } },
    ];
  }
  const max = Math.min(limit, 1000);
  // One round trip: newest items with their proposed and published revisions joined on the primary key.
  const rows = await db.collection<ItemDoc>("city_vibe_items").aggregate<ItemDoc & { d: RevisionDoc[]; p: RevisionDoc[] }>([
    ...(Object.keys(match).length ? [{ $match: match }] : []),
    { $sort: { _id: -1 } }, { $limit: max },
    { $lookup: { from: "city_vibe_revisions", localField: "draftRevisionId", foreignField: "_id", as: "d" } },
    { $lookup: { from: "city_vibe_revisions", localField: "publishedRevisionId", foreignField: "_id", as: "p" } },
  ]).toArray();
  const out = rows.flatMap(({ d, p, ...item }) => {
    const draft = d[0];
    if (!draft) return [];
    const published = p[0];
    return [{ item: item as ItemDoc, draft, published, shown: (published ?? draft).content as Partial<RevisionContent>, status: statusOf(item as ItemDoc, draft, published, now) }];
  });
  return Object.assign(out, { capped: rows.length >= max });
}

/** "2 h ago", "3 min ago": how long something has been waiting. */
export function ago(d: Date, now = new Date()) {
  const m = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/** A city vibe and its history, or the standard "not found" page when the id is wrong or the person may not see it. */
export async function loadItemOrNotFound(db: Db, user: StaffUser, id: string) {
  try { return await getItemDetail(db, user, id); }
  catch (e) { if (e instanceof NotFoundError || e instanceof ForbiddenError) notFound(); throw e; }
}
