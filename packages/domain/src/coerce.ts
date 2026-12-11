const toDate = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d;
};

const mapDates = (o: unknown, keys: string[]): unknown => {
  if (!o || typeof o !== "object" || Array.isArray(o)) return o;
  const r: Record<string, unknown> = { ...(o as Record<string, unknown>) };
  for (const k of keys) if (k in r) r[k] = toDate(r[k]);
  return r;
};

/**
 * Drafts arrive as JSON (ISO strings) and may be incomplete. Convert known date fields to
 * real Dates so MongoDB stores BSON Dates, never strings. Unparseable values are left as-is
 * so submit-time validation reports them.
 */
export function coerceDraftDates(content: Record<string, unknown>): Record<string, unknown> {
  const c = mapDates(content, ["incidentStart", "expectedEnd", "reviewDueAt"]) as Record<string, unknown>;
  if (Array.isArray(c.windows)) c.windows = c.windows.map((w) => mapDates(w, ["start", "end"]));
  if (Array.isArray(c.evidence)) c.evidence = c.evidence.map((e) => mapDates(e, ["publishedAt", "observedAt", "expiresAt"]));
  return c;
}
