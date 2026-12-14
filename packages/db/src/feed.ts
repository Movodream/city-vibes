import type { Db } from "mongodb";
import { displayState, isEligible, type RevisionContent } from "@cv/domain";
import type { ItemDoc, RevisionDoc } from "./services";
import { activeControls, isWithdrawn } from "./controls";

export interface PublicItem {
  publicId: string; cityName: string; categoryCode: string; subtypeCode: string;
  title: string; flashText: string; description: string; actionText?: string;
  severity: string; priority: string; impact: string; state: "UPCOMING" | "ONGOING";
  incidentStart: string; expectedEnd: string | null; verifiedAt: string | null;
  source: { issuer: string; url?: string; reference?: string }[];
  locations: string[]; windows: { start: string; end: string }[];
}

const PRIORITY_RANK: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MODERATE: 2, LOW: 3, INFO: 4 };

/** Explicit public DTO: never leaks drafts, internal notes, or private evidence fields. */
function toPublic(item: ItemDoc, rev: RevisionDoc, now: Date): PublicItem {
  const c = rev.content as unknown as RevisionContent;
  return {
    publicId: item.publicId, cityName: item.cityName, categoryCode: c.categoryCode, subtypeCode: c.subtypeCode,
    title: c.title, flashText: c.flashText, description: c.description, actionText: c.actionText,
    severity: c.severity, priority: c.priority, impact: c.impact, state: displayState(c.incidentStart, now),
    incidentStart: new Date(c.incidentStart).toISOString(), expectedEnd: c.expectedEnd ? new Date(c.expectedEnd).toISOString() : null,
    verifiedAt: rev.verification.at ? rev.verification.at.toISOString() : null,
    source: c.evidence.map((e) => ({ issuer: e.issuer, url: e.url, reference: e.reference })),
    locations: c.linkedLocationIds ?? [], windows: c.windows.map((w) => ({ start: new Date(w.start).toISOString(), end: new Date(w.end).toISOString() })),
  };
}

function eligibleNow(item: ItemDoc, rev: RevisionDoc, now: Date) {
  const c = rev.content as unknown as RevisionContent;
  return isEligible({
    publishedRevisionId: item.publishedRevisionId?.toString() ?? null, revisionId: rev._id.toString(),
    paused: item.liveControl.paused, withdrawn: item.liveControl.withdrawn, incidentStatus: item.liveControl.incidentStatus,
    verifiedUntil: item.liveControl.verifiedUntil, sourceExpiresAt: c.evidence.map((e) => e.expiresAt).filter(Boolean).sort((a, b) => a!.getTime() - b!.getTime())[0] ?? null,
    expectedEnd: c.expectedEnd, windows: c.windows,
  }, now);
}

/** Authoritative per-request eligibility check; the worker is only a trigger. */
export async function listPublicFeed(db: Db, cityName: string, now = new Date()): Promise<PublicItem[]> {
  // One round trip for items + their published revision (join on the primary key), controls fetched alongside.
  // The index narrows to live candidates; eligibleNow below stays the authority.
  const [joined, controls] = await Promise.all([
    db.collection<ItemDoc>("city_vibe_items").aggregate<ItemDoc & { rev: RevisionDoc[] }>([
      { $match: { cityName, publishedRevisionId: { $ne: null }, "liveControl.withdrawn": false, "liveControl.paused": false, "liveControl.incidentStatus": { $nin: ["RESOLVED", "CANCELLED"] } } },
      { $lookup: { from: "city_vibe_revisions", localField: "publishedRevisionId", foreignField: "_id", as: "rev" } },
    ]).toArray(),
    activeControls(db),
  ]);
  const rows: { item: ItemDoc; rev: RevisionDoc }[] = [];
  for (const { rev: revs, ...item } of joined) {
    const rev = revs[0];
    if (rev && !isWithdrawn(controls, item.cityName, item.categoryCode) && eligibleNow(item as ItemDoc, rev, now)) rows.push({ item: item as ItemDoc, rev });
  }
  rows.sort((a, b) => {
    const ca = a.rev.content as unknown as RevisionContent, cb = b.rev.content as unknown as RevisionContent;
    return (PRIORITY_RANK[ca.priority]! - PRIORITY_RANK[cb.priority]!) || (SEVERITY_RANK[ca.severity]! - SEVERITY_RANK[cb.severity]!)
      || ((b.rev.verification.at?.getTime() ?? 0) - (a.rev.verification.at?.getTime() ?? 0)) || a.item.publicId.localeCompare(b.item.publicId);
  });
  return rows.map((r) => toPublic(r.item, r.rev, now));
}

export async function getPublicItem(db: Db, publicId: string, now = new Date()): Promise<PublicItem | null> {
  const item = await db.collection<ItemDoc>("city_vibe_items").findOne({ publicId });
  if (!item?.publishedRevisionId) return null;
  const [rev, controls] = await Promise.all([db.collection<RevisionDoc>("city_vibe_revisions").findOne({ _id: item.publishedRevisionId }), activeControls(db)]);
  if (!rev || isWithdrawn(controls, item.cityName, item.categoryCode) || !eligibleNow(item, rev, now)) return null;
  return toPublic(item, rev, now);
}
