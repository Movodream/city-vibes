import "server-only";
import type { Db } from "mongodb";
import type { RevisionContent } from "@cv/domain";
import type { ItemDoc, RevisionDoc } from "@cv/db";
import type { StaffUser } from "./session";
import { statusOf, type Status } from "./status";

export interface AlertRow {
  item: ItemDoc; draft: RevisionDoc; published?: RevisionDoc;
  shown: Partial<RevisionContent>; status: Status;
}

/** Items the user may see, each with its proposed and published revision and a derived status. */
export async function loadAlertRows(db: Db, user: StaffUser, now = new Date(), limit = 200): Promise<AlertRow[]> {
  const scoped = user.role !== "SUPER_ADMIN" && user.cityIds.length > 0 ? user.cityIds[0] : undefined;
  // One round trip: newest items (uses the cityId+_id index) with their proposed and published revisions joined on the primary key.
  const rows = await db.collection<ItemDoc>("city_pulse_items").aggregate<ItemDoc & { d: RevisionDoc[]; p: RevisionDoc[] }>([
    ...(scoped ? [{ $match: { cityId: scoped } }] : []),
    { $sort: { _id: -1 } }, { $limit: Math.min(limit, 500) },
    { $lookup: { from: "city_pulse_revisions", localField: "draftRevisionId", foreignField: "_id", as: "d" } },
    { $lookup: { from: "city_pulse_revisions", localField: "publishedRevisionId", foreignField: "_id", as: "p" } },
  ]).toArray();
  return rows.flatMap(({ d, p, ...item }) => {
    const draft = d[0];
    if (!draft) return [];
    const published = p[0];
    return [{ item: item as ItemDoc, draft, published, shown: (published ?? draft).content as Partial<RevisionContent>, status: statusOf(item as ItemDoc, draft, published, now) }];
  });
}

/** "2 h ago", "3 min ago": how long something has been waiting. */
export function ago(d: Date, now = new Date()) {
  const m = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}
