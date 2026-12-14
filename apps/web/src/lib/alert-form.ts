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
  const tz = text(f, "timezone") ?? CITY.tz;
  const local = localIn(tz);
  const cat = text(f, "categoryCode") ?? "TRAFFIC";
  const ws = f.getAll("ws"), we = f.getAll("we");
  const windows = ws.map((s, i) => ({ start: local(s), end: local(we[i]) })).filter((w) => w.start || w.end);

  const details: Record<string, unknown> = {};
  for (const fld of categories.find((c) => c.code === cat)?.fields ?? []) {
    const v = text(f, `d_${fld.key}`);
    if (v === undefined) continue;
    details[fld.key] = fld.key === "roadIds" || fld.key === "affectedVehicles" ? list(v) : v;
  }
  if (cat === "TRAFFIC" && !details.roadIds) details.roadIds = [];

  const observedAt = local(f.get("observedAt"));
  const evidence: Record<string, unknown>[] = [{ issuer: text(f, "issuer"), url: text(f, "url"), reference: text(f, "reference"), observedAt, expiresAt: local(f.get("expiresAt")) ?? null }];
  const xi = f.getAll("xi"), xr = f.getAll("xr");
  xi.forEach((issuer, i) => {
    const i2 = String(issuer).trim(), v = String(xr[i] ?? "").trim();
    if (!i2 && !v) return;
    evidence.push({ issuer: i2 || undefined, url: /^https?:\/\//i.test(v) ? v : undefined, reference: /^https?:\/\//i.test(v) ? undefined : v || undefined, observedAt });
  });

  const sub = text(f, "subtype");
  return prune({
    cityName: text(f, "cityName") ?? CITY.code, categoryCode: cat, subtypeCode: sub ? subtypeCode(sub) : undefined, language: text(f, "language") ?? "en-IN",
    title: text(f, "title"), externalRef: text(f, "externalRef"), flashText: text(f, "flashText"), description: text(f, "description"), actionText: text(f, "actionText"),
    scope: text(f, "scope"), linkedLocationIds: list(text(f, "locations")), impact: text(f, "impact"), travelImpact: f.get("travelImpact") === "on",
    incidentStart: local(f.get("incidentStart")), expectedEnd: local(f.get("expectedEnd")) ?? null, expectedEndReason: text(f, "expectedEndReason"),
    timezone: tz, windows, reviewDueAt: local(f.get("reviewDueAt")),
    severity: text(f, "severity"), priority: text(f, "priority"), audience: [text(f, "audience") ?? "ALL"],
    details, evidence, entryMode: text(f, "entryMode") ?? "MANUAL", internalNotes: text(f, "internalNotes"),
  });
}

export interface EditorDefaults {
  v: Record<string, string | boolean>;
  windows: { s: string; e: string }[];
  refs: { i: string; r: string }[];
}

/** Stored content -> default values for the editor. */
export function toEditorDefaults(c: Record<string, unknown>, categories: CategoryDef[], tz = CITY.tz): EditorDefaults {
  const toInput = (d: unknown) => (d instanceof Date ? DateTime.fromJSDate(d).setZone(tz).toFormat("yyyy-LL-dd'T'HH:mm") : "");
  const s = (x: unknown) => (typeof x === "string" ? x : "");
  const w = (Array.isArray(c.windows) ? c.windows : []) as { start?: Date; end?: Date }[];
  const evs = (Array.isArray(c.evidence) ? c.evidence : []) as Record<string, unknown>[];
  const ev = evs[0] ?? {};
  const dt = (c.details ?? {}) as Record<string, unknown>;
  const cat = s(c.categoryCode) || "TRAFFIC";
  const saved = Boolean(c.title); // a draft that already exists keeps blanks blank; only a brand-new city vibe starts with suggested values
  const v: Record<string, string | boolean> = {
    cityName: s(c.cityName) || CITY.code, categoryCode: cat, subtype: categories.find((x) => x.code === cat)?.subtypes.find((n) => subtypeCode(n) === s(c.subtypeCode)) ?? "", language: s(c.language) || "en-IN",
    title: s(c.title), externalRef: s(c.externalRef), flashText: s(c.flashText), description: s(c.description), actionText: s(c.actionText),
    scope: s(c.scope) || (saved ? "" : "ROAD"), locations: Array.isArray(c.linkedLocationIds) ? c.linkedLocationIds.join(", ") : "", impact: s(c.impact) || (saved ? "" : "RESTRICTED"), travelImpact: c.travelImpact === true,
    incidentStart: toInput(c.incidentStart), expectedEnd: toInput(c.expectedEnd), expectedEndReason: s(c.expectedEndReason), reviewDueAt: toInput(c.reviewDueAt), timezone: s(c.timezone) || tz,
    severity: s(c.severity) || (saved ? "" : "MODERATE"), priority: s(c.priority) || (saved ? "" : "P2"), audience: (Array.isArray(c.audience) && typeof c.audience[0] === "string" ? c.audience[0] : "ALL") as string,
    entryMode: s(c.entryMode) || "MANUAL", issuer: s(ev.issuer), reference: s(ev.reference), url: s(ev.url), observedAt: toInput(ev.observedAt), expiresAt: toInput(ev.expiresAt), internalNotes: s(c.internalNotes),
  };
  for (const fld of categories.find((c) => c.code === cat)?.fields ?? []) { const x = dt[fld.key]; v[`d_${fld.key}`] = Array.isArray(x) ? x.join(", ") : s(x); }
  return {
    v, windows: w.length ? w.map((x) => ({ s: toInput(x.start), e: toInput(x.end) })) : [{ s: "", e: "" }],
    refs: evs.slice(1).map((e) => ({ i: s(e.issuer), r: s(e.url) || s(e.reference) })),
  };
}
