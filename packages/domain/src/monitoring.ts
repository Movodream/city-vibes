export const SHIFTS = ["MORNING", "MIDDAY", "AFTERNOON", "EVENING", "CLOSING"] as const;
export type ShiftId = (typeof SHIFTS)[number];

export const CHECK_RESULTS = ["UPDATE_FOUND", "NO_RELEVANT_UPDATE", "SOURCE_UNAVAILABLE"] as const;
export type CheckResult = (typeof CHECK_RESULTS)[number];

export const SHIFT_LABEL: Record<ShiftId, string> = {
  MORNING: "Morning", MIDDAY: "Midday", AFTERNOON: "Afternoon", EVENING: "Evening", CLOSING: "Closing",
};
export const RESULT_LABEL: Record<CheckResult, string> = {
  UPDATE_FOUND: "Update found", NO_RELEVANT_UPDATE: "No relevant update", SOURCE_UNAVAILABLE: "Source unavailable",
};

export interface CheckLike { sourceId: string; result: CheckResult }

/** Latest check per source wins. A source is covered if it has any check, including "unavailable". */
export function missingMandatory(mandatorySourceIds: string[], checks: CheckLike[]): string[] {
  const done = new Set(checks.map((c) => c.sourceId));
  return mandatorySourceIds.filter((id) => !done.has(id));
}

/** Completion needs every mandatory source checked, or an explicit exception reason. */
export function canComplete(mandatorySourceIds: string[], checks: CheckLike[], exceptionReason?: string): { ok: true } | { ok: false; missing: string[] } {
  const missing = missingMandatory(mandatorySourceIds, checks);
  if (missing.length === 0 || (exceptionReason && exceptionReason.trim())) return { ok: true };
  return { ok: false, missing };
}
