import { inWindow, type TimeWindow } from "./windows";

export type IncidentStatus = "UPCOMING" | "ONGOING" | "RESOLVED" | "CANCELLED" | "UNKNOWN";

export interface EligibilityInput {
  publishedRevisionId: string | null;
  revisionId: string;
  paused: boolean;
  withdrawn: boolean;
  incidentStatus: IncidentStatus;
  verifiedUntil: Date | null;
  sourceExpiresAt: Date | null;
  expectedEnd: Date | null;
  windows: TimeWindow[];
}

export type Hidden =
  | "NOT_PUBLISHED_REVISION" | "PAUSED" | "WITHDRAWN" | "RESOLVED" | "STALE"
  | "SOURCE_EXPIRED" | "PAST_EXPECTED_END" | "OUTSIDE_WINDOW";

export function explainEligibility(i: EligibilityInput, now: Date): { eligible: true } | { eligible: false; reason: Hidden } {
  const t = now.getTime();
  if (i.publishedRevisionId === null || i.publishedRevisionId !== i.revisionId) return { eligible: false, reason: "NOT_PUBLISHED_REVISION" };
  if (i.paused) return { eligible: false, reason: "PAUSED" };
  if (i.withdrawn) return { eligible: false, reason: "WITHDRAWN" };
  if (i.incidentStatus === "RESOLVED" || i.incidentStatus === "CANCELLED") return { eligible: false, reason: "RESOLVED" };
  if (!i.verifiedUntil || t >= i.verifiedUntil.getTime()) return { eligible: false, reason: "STALE" };
  if (i.sourceExpiresAt && t >= i.sourceExpiresAt.getTime()) return { eligible: false, reason: "SOURCE_EXPIRED" };
  if (i.expectedEnd && t >= i.expectedEnd.getTime()) return { eligible: false, reason: "PAST_EXPECTED_END" };
  if (!inWindow(i.windows, now)) return { eligible: false, reason: "OUTSIDE_WINDOW" };
  return { eligible: true };
}

export const isEligible = (i: EligibilityInput, now: Date) => explainEligibility(i, now).eligible;

/** Label shown to customers: never "ongoing" before incident start. */
export function displayState(incidentStart: Date, now: Date): "UPCOMING" | "ONGOING" {
  return now.getTime() < incidentStart.getTime() ? "UPCOMING" : "ONGOING";
}
