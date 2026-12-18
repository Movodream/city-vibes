import "server-only";
import { DateTime } from "luxon";
import { subtypeCode, type CategoryDef } from "./item-fields";

export const CITY = { code: "AMR", name: "Amritsar", tz: "Asia/Kolkata" }; // fallback when the form omits a city

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || undefined;
const list = (v?: string) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** Operators type city-local time; we persist UTC. */
const localIn = (tz: string) => (v: FormDataEntryValue | null | undefined) => {
  const s = String(v ?? "").trim();
  if (!s) return undefined;
  const d = DateTime.fromISO(s, { zone: tz });
  return d.isValid ? d.toUTC().toJSDate() : undefined;
};

/** Drop undefined keys so empty optional fields are omitted, not stored as null (zod rejects null for optional strings). */
function prune<T>(v: T): T {
  if (Array.isArray(v)) return v.map(prune) as T;
  if (v && typeof v === "object" && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, prune(x)])) as T;
  return v;
}

export function parseItemForm(f: FormData, categories: CategoryDef[]): Record<string, unknown> {
  const tz = CITY.tz; // Every time in the system is India time.
  const local = localIn(tz);
  const cat = text(f, "categoryCode") ?? "TRAFFIC";
  // Customers see a city vibe from its start until its end. With no end it stays until it is resolved or its verification runs out.
  const startAt = local(text(f, "incidentStart") ?? ""), endAt = local(text(f, "expectedEnd") ?? "");
  const windows = startAt ? [{ start: startAt, end: endAt ?? new Date(startAt.getTime() + 365 * 86_400_000) }] : [];

  const details: Record<string, unknown> = {};
  for (const fld of categories.find((c) => c.code === cat)?.fields ?? []) {
    const v = text(f, `d_${fld.key}`);
    if (v === undefined) continue;
    details[fld.key] = fld.key === "roadIds" ? list(v) : v;
  }
  if (cat === "TRAFFIC" && !details.roadIds) details.roadIds = [];


  const sub = text(f, "subtype");
  return prune({
    cityName: text(f, "cityName") ?? CITY.code, categoryCode: cat, subtypeCode: sub ? subtypeCode(sub) : undefined,
    title: text(f, "title"), flashText: text(f, "flashText"), description: text(f, "description"),
    scope: text(f, "scope"), linkedLocationIds: list(text(f, "locations")), impact: text(f, "impact"), travelImpact: f.get("travelImpact") === "on",
    incidentStart: local(f.get("incidentStart")), expectedEnd: local(f.get("expectedEnd")) ?? null, expectedEndReason: text(f, "expectedEndReason"),
    windows, reviewDueAt: local(f.get("reviewDueAt")),
    severity: text(f, "severity"), priority: text(f, "priority"),
    details, internalNotes: text(f, "internalNotes"),
  });
}

export interface EditorDefaults {
  v: Record<string, string | boolean>;
}

/** Stored content -> default values for the editor. */
export function toEditorDefaults(c: Record<string, unknown>, categories: CategoryDef[], tz = CITY.tz): EditorDefaults {
  const toInput = (d: unknown) => (d instanceof Date ? DateTime.fromJSDate(d).setZone(tz).toFormat("yyyy-LL-dd'T'HH:mm") : "");
  const s = (x: unknown) => (typeof x === "string" ? x : "");
  const dt = (c.details ?? {}) as Record<string, unknown>;
  const cat = s(c.categoryCode) || "TRAFFIC";
  const saved = Boolean(c.title); // a draft that already exists keeps blanks blank; only a brand-new city vibe starts with suggested values
  const v: Record<string, string | boolean> = {
    cityName: s(c.cityName) || CITY.code, categoryCode: cat, subtype: categories.find((x) => x.code === cat)?.subtypes.find((n) => subtypeCode(n) === s(c.subtypeCode)) ?? "",
    title: s(c.title), flashText: s(c.flashText), description: s(c.description),
    scope: s(c.scope) || (saved ? "" : "ROAD"), locations: Array.isArray(c.linkedLocationIds) ? c.linkedLocationIds.join(", ") : "", impact: s(c.impact) || (saved ? "" : "RESTRICTED"), travelImpact: c.travelImpact === true,
    incidentStart: toInput(c.incidentStart), expectedEnd: toInput(c.expectedEnd), expectedEndReason: s(c.expectedEndReason), reviewDueAt: toInput(c.reviewDueAt),
    severity: s(c.severity) || (saved ? "" : "MODERATE"), priority: s(c.priority) || (saved ? "" : "P2"),
    internalNotes: s(c.internalNotes),
  };
  for (const fld of categories.find((c) => c.code === cat)?.fields ?? []) { const x = dt[fld.key]; v[`d_${fld.key}`] = Array.isArray(x) ? x.join(", ") : s(x); }
  return {
    v,
  };
}
