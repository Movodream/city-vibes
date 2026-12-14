import { explainEligibility, displayState, type RevisionContent } from "@cv/domain";
import type { ItemDoc, RevisionDoc } from "@cv/db";

export type Tone = "live" | "scheduled" | "waiting" | "attention" | "paused" | "ended" | "draft";
export type Group = "live" | "scheduled" | "verify" | "approve" | "attention" | "other";

export interface Status { key: string; label: string; hint?: string; tone: Tone; group: Group }

const earliestExpiry = (c: RevisionContent) =>
  c.evidence.map((e) => e.expiresAt).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

/** One plain-language status per city vibe, derived from current data (never from a stored flag). */
export function statusOf(item: ItemDoc, draft: RevisionDoc, published: RevisionDoc | undefined, now: Date): Status {
  if (published) {
    const lc = item.liveControl;
    const c = published.content as unknown as RevisionContent;
    if (lc.withdrawn) return { key: "withdrawn", label: "Withdrawn", tone: "ended", group: "other" };
    if (lc.incidentStatus === "RESOLVED" || lc.incidentStatus === "CANCELLED") return { key: "resolved", label: "Resolved", tone: "ended", group: "other" };
    if (lc.paused) return { key: "paused", label: "Paused", hint: "Hidden from the app", tone: "paused", group: "attention" };
    if (!lc.verifiedUntil || lc.verifiedUntil <= now) return { key: "stale", label: "Needs re-verification", hint: "Hidden until verified again", tone: "attention", group: "attention" };
    const r = explainEligibility({
      publishedRevisionId: String(item.publishedRevisionId), revisionId: String(published._id), paused: false, withdrawn: false,
      incidentStatus: lc.incidentStatus, verifiedUntil: lc.verifiedUntil, sourceExpiresAt: earliestExpiry(c), expectedEnd: c.expectedEnd, windows: c.windows,
    }, now);
    if (r.eligible) {
      return { key: "live", label: "Live", hint: displayState(c.incidentStart, now) === "UPCOMING" ? "Showing as an upcoming notice" : "Showing now", tone: "live", group: "live" };
    }
    if (r.reason === "OUTSIDE_WINDOW") {
      const first = Math.min(...c.windows.map((w) => w.start.getTime()));
      const last = Math.max(...c.windows.map((w) => w.end.getTime()));
      if (now.getTime() < first) return { key: "scheduled", label: "Scheduled", hint: "Not shown yet", tone: "scheduled", group: "scheduled" };
      if (now.getTime() >= last) return { key: "ended", label: "Ended", hint: "All windows have passed", tone: "ended", group: "other" };
      return { key: "gap", label: "Between windows", hint: "Hidden until the next window", tone: "scheduled", group: "scheduled" };
    }
    if (r.reason === "SOURCE_EXPIRED") return { key: "source", label: "Source expired", hint: "Hidden — confirm with the source", tone: "attention", group: "attention" };
    return { key: "ended", label: "Ended", tone: "ended", group: "other" };
  }
  switch (draft.approvalState) {
    case "DRAFT": return { key: "draft", label: "Draft", hint: "Not submitted", tone: "draft", group: "other" };
    case "RETURNED": return { key: "returned", label: "Returned for changes", tone: "attention", group: "attention" };
    case "REJECTED": return { key: "rejected", label: "Rejected", tone: "ended", group: "other" };
    case "REVIEW":
      if (draft.verification.state === "VERIFIED") return { key: "ready", label: "Ready to approve", hint: "Evidence verified", tone: "waiting", group: "approve" };
      if (draft.verification.state === "FAILED") return { key: "failed", label: "Verification failed", tone: "attention", group: "attention" };
      return { key: "verify", label: "Waiting for verification", tone: "waiting", group: "verify" };
    default: return { key: "draft", label: "Draft", tone: "draft", group: "other" };
  }
}

export const LIFECYCLE = ["Draft", "Submitted", "Verified", "Approved", "Live", "Resolved"] as const;

/** How far along the lifecycle a city vibe is (index into LIFECYCLE), plus whether it ended off-path. */
// ---- the four independent status dimensions shown as columns (verification, approval, incident, publication) ----
export type TagTone = "green" | "orange" | "red" | "blue" | "purple" | "gray";
export interface Dim { label: string; tone: TagTone }

export function dims(item: ItemDoc, draft: RevisionDoc, status: Status, now: Date) {
  const c = draft.content as unknown as Partial<RevisionContent>;
  const sev = String(c.severity ?? "");
  const severity: Dim = sev === "CRITICAL" || sev === "HIGH" ? { label: sev === "HIGH" ? "High" : "Critical", tone: "red" }
    : sev === "MODERATE" ? { label: "Moderate", tone: "orange" } : sev ? { label: sev.charAt(0) + sev.slice(1).toLowerCase(), tone: "gray" } : { label: "—", tone: "gray" };
  const v = draft.verification.state;
  const verification: Dim = v === "VERIFIED" ? { label: "Verified", tone: "green" } : v === "FAILED" ? { label: "Failed", tone: "red" } : v === "STALE" ? { label: "Stale", tone: "orange" }
    : draft.approvalState === "DRAFT" ? { label: "Not sent", tone: "gray" } : { label: "Pending", tone: "orange" };
  const a = draft.approvalState;
  const approval: Dim = a === "APPROVED" ? { label: "Approved", tone: "green" } : a === "REVIEW" ? { label: "Review", tone: "orange" } : a === "RETURNED" ? { label: "Returned", tone: "orange" }
    : a === "REJECTED" ? { label: "Rejected", tone: "red" } : { label: "Draft", tone: "gray" };
  const inc = item.liveControl.incidentStatus;
  const start = c.incidentStart ? new Date(c.incidentStart as Date) : null;
  const incident: Dim = inc === "RESOLVED" ? { label: "Resolved", tone: "gray" } : inc === "CANCELLED" ? { label: "Cancelled", tone: "gray" }
    : start ? (now < start ? { label: "Upcoming", tone: "orange" } : { label: "Ongoing", tone: "green" }) : { label: "—", tone: "gray" };
  const k = status.key;
  const publication: Dim = k === "live" ? { label: "Live", tone: "green" } : k === "scheduled" || k === "gap" ? { label: "Scheduled", tone: "blue" } : k === "paused" ? { label: "Paused", tone: "orange" }
    : k === "stale" || k === "source" ? { label: "Re-verify", tone: "orange" } : k === "ended" || k === "resolved" || k === "withdrawn" ? { label: "Ended", tone: "gray" } : { label: "Unpublished", tone: "gray" };
  return { severity, verification, approval, incident, publication };
}
