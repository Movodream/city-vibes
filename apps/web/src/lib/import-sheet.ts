import "server-only";
import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import readXlsxFile from "read-excel-file/node";
import { submitContent, policyIssues, type CategoryPolicy } from "@cv/domain";
import { subtypeCode, SCOPE_OPTS, IMPACT_OPTS, SEVERITY_OPTS, type CategoryDef } from "./item-fields";

const ZONE = "Asia/Kolkata";
export const MAX_ROWS = 300;
export const MAX_BYTES = 5 * 1024 * 1024;

/** Column names we recognise (case and spacing ignored). Extra columns are ignored. */
const ALIASES: Record<string, string[]> = {
  city: ["city"], category: ["category"],
  title: ["city vibe / headline", "headline", "title", "city vibe"], location: ["location / area", "location", "area"],
  when: ["applicable date & time (ist)", "applicable date & time", "date & time", "date"], status: ["status"], priority: ["priority"],
  info: ["verified or reported information", "information", "description", "details"],
  // The editor's steps, one column each. Category details are added from the categories in Settings (see readSheet).
  subtype: ["type", "subtype", "city vibe type"], flash: ["short description"], full: ["full description"],
  scope: ["area affected", "scope"], places: ["place or location name", "place or location", "locations"], impact: ["impact"], travel: ["affects travel"],
  startAt: ["starts", "start", "start time"], endAt: ["expected end", "ends", "end"], endReason: ["why is the end unknown", "end reason"], checkBy: ["check again by"],
  severity: ["severity"], notes: ["internal notes", "notes"],
};
export interface SheetColumn { letter: string; header: string; field?: string; sample: string }
const letter = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
export type RawRow = Record<string, string>;
const cellText = (c: unknown) => (c instanceof Date ? DateTime.fromJSDate(c).setZone(ZONE).toFormat("d LLL yyyy, HH:mm") : String(c ?? "").trim());

export class ImportError extends Error {}

/** Finds the sheet and header row that hold City, Category and Headline, and returns its rows by field name. */
export async function readSheet(buf: Buffer, detailFields: { key: string; label: string }[] = []): Promise<{ sheet: string; headerRow: number; columns: SheetColumn[]; rows: RawRow[] }> {
  let sheets: { sheet: string; data: unknown[][] }[];
  try { sheets = (await readXlsxFile(buf)) as unknown as typeof sheets; } catch { throw new ImportError("This file couldn’t be read. Save it as an Excel .xlsx file and try again."); }
  const aliases: Record<string, string[]> = { ...ALIASES, ...Object.fromEntries(detailFields.map((f) => [`d_${f.key}`, [norm(f.label)]])) };
  for (const { sheet, data } of sheets) {
    for (let h = 0; h < Math.min(20, data.length); h++) {
      const cols: Record<string, number> = {};
      (data[h] ?? []).forEach((c, i) => { const n = norm(c); for (const [field, names] of Object.entries(aliases)) if (cols[field] === undefined && names.includes(n)) cols[field] = i; });
      if (cols.city === undefined || cols.category === undefined || cols.title === undefined) continue;
      const rows = data.slice(h + 1).map((r) => Object.fromEntries(Object.entries(cols).map(([f, i]) => [f, cellText(r[i])]))).filter((r) => Object.values(r).some(Boolean));
      if (rows.length > MAX_ROWS) throw new ImportError(`This sheet has ${rows.length} rows. Import up to ${MAX_ROWS} at a time.`);
      if (!rows.length) throw new ImportError("The sheet has a header row but no data rows.");
      const body = data.slice(h + 1);
      const byIndex = new Map(Object.entries(cols).map(([f, i]) => [i, f]));
      const columns: SheetColumn[] = (data[h] ?? []).map((c, i) => ({ letter: letter(i), header: String(c ?? "").trim(), field: byIndex.get(i), sample: cellText(body.map((r) => r[i]).find((v) => cellText(v)) ) })).filter((c) => c.header);
      return { sheet, headerRow: h + 1, columns, rows };
    }
  }
  throw new ImportError("No sheet has City, Category and Headline columns. Check the column names.");
}

const MON = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
const monthNo = (m: string) => MON.split("|").indexOf(m.slice(0, 3).toLowerCase()) + 1;

/** Reads "14 Dec, 18:30", "14–15 Dec; …", "12 Dec – 20 Dec", "14 Dec, 11:00–19:00". Never guesses a time that isn't written. */
function parseWhen(t: string, year: number): { start?: DateTime; end?: DateTime; dateOnly?: DateTime; dateEnd?: DateTime; extraTimes: boolean } | null {
  const a = new RegExp(`(\\d{1,2})\\s*(?:[–—-]\\s*(\\d{1,2}))?\\s*(${MON})[a-z]*`, "i").exec(t);
  if (!a) return null;
  let d2 = a[2] ? +a[2] : +a[1], m2 = monthNo(a[3]!);
  const b = new RegExp(`^\\s*[–—-]\\s*(\\d{1,2})\\s*(${MON})[a-z]*`, "i").exec(t.slice(a.index + a[0].length));
  if (b) { d2 = +b[1]!; m2 = monthNo(b[2]!); }
  const day = (d: number, m: number) => DateTime.fromObject({ year, month: m, day: d }, { zone: ZONE });
  const s = day(+a[1]!, monthNo(a[3]!)), e = day(d2, m2);
  if (!s.isValid || !e.isValid) return null;
  const rest = t.replace(a[0], " ");
  const at = (d: DateTime, h: number, m: number) => d.set({ hour: h, minute: m });
  // A time needs a colon (19:00) or am/pm (7pm). A bare number is not a time, so "14" or "2026" is never read as one.
  type Tm = { h: number; m: number; ap?: string; ok: boolean };
  const tm = (h: string | undefined, m: string | undefined, ap: string | undefined): Tm => ({ h: +(h ?? 0), m: +(m ?? 0), ap: ap?.toLowerCase().replace(/\./g, ""), ok: m !== undefined || ap !== undefined });
  const to24 = (x: Tm, inherit?: string) => { const ap = x.ap ?? inherit; if (!ap) return x.h < 24 ? x.h : NaN; if (x.h < 1 || x.h > 12) return NaN; return (x.h % 12) + (ap === "pm" ? 12 : 0); };
  const TOKEN = "(\\d{1,2})(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?";
  const range = new RegExp(`\\b${TOKEN}\\s*(?:[–—-]|\\bto\\b|\\btill\\b|\\buntil\\b)\\s*${TOKEN}(?!\\d)`, "i").exec(rest);
  if (range) {
    const x = tm(range[1], range[2], range[3]), y = tm(range[4], range[5], range[6]);
    if (y.ok && (x.ok || x.ap || y.ap)) {
      const h1 = to24(x, y.ap), h2 = to24(y, x.ap);
      if (Number.isFinite(h1) && Number.isFinite(h2) && h1 < 24 && h2 < 24) return { start: at(s, h1, x.m), end: at(e, h2, y.m), dateOnly: s, dateEnd: e, extraTimes: false };
    }
  }
  const singles = [...rest.matchAll(new RegExp(TOKEN, "gi"))].map((r) => tm(r[1], r[2], r[3])).filter((x) => x.ok).map((x) => ({ h: to24(x), m: x.m })).filter((x) => Number.isFinite(x.h) && x.h < 24);
  if (singles.length) return { start: at(s, singles[0]!.h, singles[0]!.m), dateOnly: s, dateEnd: e, extraTimes: singles.length > 1 };
  return { dateOnly: s, dateEnd: e, extraTimes: false };
}

const cut = (s: string, n: number) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(" ", n - 1) > n * 0.6 ? s.lastIndexOf(" ", n - 1) : n - 1).trimEnd() + "…");
const firstSentences = (s: string, n: number) => (s.length <= n ? s : cut(s, n));

const FRIENDLY: Record<string, string> = {
  title: "Headline", flashText: "Short description", description: "Full description", subtypeCode: "Type", incidentStart: "Start time", reviewDueAt: "Check-again time",
  windows: "Display window (from / until)", linkedLocationIds: "Place or location", expectedEnd: "Expected end", expectedEndReason: "Expected end or reason", scope: "Area affected", impact: "Impact", details: "Category details",
};

export interface City { code: string; name: string }
export interface MapCtx { cities: City[]; categories: CategoryDef[]; policies: Map<string, CategoryPolicy>; now: Date }
export interface MappedRow {
  n: number; cityName: string; categoryName: string; title: string; key: string;
  skip?: string; todo: string[]; guessed: string[]; content?: Record<string, unknown>;
}

const TIME_KEYS = new Set(["event_start", "event_end"]);
const PRIORITY: Record<string, string> = { high: "P1", medium: "P2", low: "P3" };
const SEVERITY: Record<string, string> = { high: "HIGH", medium: "MODERATE", low: "LOW" };

/** Reads one date and time written as "14 Dec 2026, 18:30", "14 Dec, 18:30", "2026-12-14 18:30" or "14/12/2026 18:30" (India time). */
function parseStamp(t: string | undefined, year: number): DateTime | undefined {
  const v = (t ?? "").trim().replace(/\s+/g, " ");
  if (!v) return undefined;
  for (const f of ["d LLL yyyy, HH:mm", "d LLL yyyy HH:mm", "d LLLL yyyy, HH:mm", "yyyy-LL-dd HH:mm", "yyyy-LL-dd'T'HH:mm", "d/L/yyyy HH:mm", "d/L/yyyy, HH:mm", "d LLL yyyy, h:mm a", "d LLL yyyy h:mm a"]) {
    const d = DateTime.fromFormat(v, f, { zone: ZONE, locale: "en" }); if (d.isValid) return d;
  }
  for (const f of ["d LLL, HH:mm", "d LLL HH:mm", "d LLL, h:mm a"]) { const d = DateTime.fromFormat(v, f, { zone: ZONE, locale: "en" }); if (d.isValid) return d.set({ year }); }
  return undefined;
}
/** Matches what was typed to an option by its value or its label, ignoring case. */
const pickOpt = (v: string | undefined, opts: [string, string][]) => { const n = norm(v); return n ? opts.find(([val, l]) => norm(val) === n || norm(l) === n)?.[0] : undefined; };
const yes = (v: string | undefined) => /^(yes|y|true|1)$/i.test((v ?? "").trim());

export function mapRow(raw: RawRow, n: number, ctx: MapCtx): MappedRow {
  const base = { n, cityName: raw.city ?? "", categoryName: raw.category ?? "", title: raw.title ?? "", key: "", todo: [] as string[], guessed: [] as string[] };
  const city = ctx.cities.find((c) => norm(c.name) === norm(raw.city) || c.code.toLowerCase() === norm(raw.city));
  const cat = ctx.categories.find((c) => norm(c.name) === norm(raw.category) || c.code.toLowerCase() === norm(raw.category));
  if (!raw.title) return { ...base, skip: "No headline" };
  if (!city) return { ...base, skip: `City “${raw.city || "—"}” isn’t set up. Add it in Settings first.` };
  if (!cat) return { ...base, skip: `Category “${raw.category || "—"}” isn’t a category in Settings` };
  const key = createHash("sha1").update(`${city.code}|${cat.code}|${norm(raw.title)}`).digest("hex").slice(0, 24);
  const policy = ctx.policies.get(cat.code)!; // for the end-time rule below
  const now = ctx.now;
  const guessed: string[] = [];

  const title = cut(raw.title, 70);
  if (title !== raw.title) guessed.push("The headline was shortened to 70 characters");
  const info = raw.info ?? "";
  const full = raw.full || info || raw.flash || "";
  const loc = raw.location ?? "";
  const year = DateTime.fromJSDate(now).setZone(ZONE).year;
  const when = parseWhen(raw.when ?? "", year);
  const sAt = parseStamp(raw.startAt, year), eAt = parseStamp(raw.endAt, year), cAt = parseStamp(raw.checkBy, year);
  const start = (sAt ?? when?.start)?.toUTC().toJSDate();
  const end = (eAt ?? when?.end)?.toUTC().toJSDate();
  if (when?.extraTimes) guessed.push("The sheet lists more than one time. Only the first was used");


  const dt = (d?: DateTime) => (d ? d.toFormat("yyyy-LL-dd'T'HH:mm") : undefined); // the format the editor's date picker reads
  const details: Record<string, unknown> = {};
  if (cat.code === "EVENTS") { if (sAt ?? when?.start) details.event_start = dt(sAt ?? when?.start); if (eAt ?? when?.end) details.event_end = dt(eAt ?? when?.end); }
  if (cat.code === "TRAFFIC") details.roadIds = [];
  for (const f of cat.fields) {
    const v = raw[`d_${f.key}`]?.trim(); if (!v) continue;
    details[f.key] = f.key === "roadIds" ? v.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : TIME_KEYS.has(f.key) ? (dt(parseStamp(v, year)) ?? v) : v;
  }
  const subName = raw.subtype ? cat.subtypes.find((x) => norm(x) === norm(raw.subtype) || subtypeCode(x) === subtypeCode(raw.subtype!)) : undefined;

  const pr = norm(raw.priority);
  const content: Record<string, unknown> = {
    cityName: city.code, categoryCode: cat.code,
    subtypeCode: subName ? subtypeCode(subName) : undefined,
    title, flashText: raw.flash ? cut(raw.flash, 150) : full ? firstSentences(full, 150) : undefined, description: cut([full, loc && norm(loc) !== norm(city.name) ? `Where: ${loc}` : ""].filter(Boolean).join("\n\n"), 1000) || undefined,
    scope: pickOpt(raw.scope, SCOPE_OPTS), impact: pickOpt(raw.impact, IMPACT_OPTS), travelImpact: raw.travel ? yes(raw.travel) : undefined,
    linkedLocationIds: (raw.places ?? "").split(/[,;]/).map((x) => x.trim()).filter(Boolean),
    expectedEndReason: raw.endReason?.trim() || undefined, reviewDueAt: cAt?.toUTC().toJSDate(),
    incidentStart: start, expectedEnd: end ?? (start || when || raw.startAt ? null : undefined),
    windows: start && end && end > start ? [{ start, end }] : [],
    severity: pickOpt(raw.severity, SEVERITY_OPTS) ?? SEVERITY[pr], priority: /^p[0-3]$/.test(pr) ? pr.toUpperCase() : PRIORITY[pr],
    details,
    internalNotes: cut([
      "Imported from Excel. Check every detail before verifying.",
      raw.notes,
      loc && `Location in the sheet: ${loc}`, raw.when && `Date and time in the sheet: “${raw.when}”`, raw.status && `Status in the sheet: ${raw.status}`,
      ...guessed,
    ].filter(Boolean).join("\n"), 2000),
  };
  for (const k of Object.keys(content)) if (content[k] === undefined) delete content[k];

  // What is still missing before this can be submitted for verification.
  const todo = new Set<string>();
  const parsed = submitContent.safeParse(content);
  if (!parsed.success) for (const i of parsed.error.issues) todo.add(FRIENDLY[String(i.path[0])] ?? String(i.path[0]));
  for (const k of Object.keys(policyIssues({ expectedEnd: (content.expectedEnd as Date | null) ?? null, reviewDueAt: (content.reviewDueAt as Date | undefined) ?? now }, policy))) todo.add(FRIENDLY[k] ?? (k.includes("expires") ? "Source expiry" : k));
  if (!start && (raw.when || raw.startAt)) todo.add("Start time");
  if (raw.endAt && !eAt) todo.add("Expected end");
  if (raw.checkBy && !cAt) todo.add("Check-again time");
  if (raw.subtype && !subName) todo.add("Type");
  return { ...base, key, todo: [...todo], guessed, content };
}

const IST = (d: unknown) => (d instanceof Date ? DateTime.fromJSDate(d).setZone(ZONE).toFormat("d LLL, HH:mm") : "");
const clip = (t: string, n = 90) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
/** For one mapped row: what each Excel cell became. */
export function describeRow(raw: RawRow, c: Record<string, unknown>): { field: string; from: string; saved: string }[] {
  const out: { field: string; from: string; saved: string }[] = [];
  const add = (key: string, saved: string) => { if (raw[key]) out.push({ field: key, from: clip(raw[key]), saved }); };
  add("city", String(c.cityName));
  add("category", String(c.categoryCode));
  add("title", clip(String(c.title)));
  add("info", c.flashText ? `Short description: ${clip(String(c.flashText), 60)}` : "");
  add("location", "Added to the description");
  add("when", [c.incidentStart ? `Start ${IST(c.incidentStart)}` : "No start time", c.expectedEnd ? `End ${IST(c.expectedEnd)}` : "no end time"].join(", "));
  add("priority", c.priority ? `${c.priority} · ${String(c.severity).toLowerCase()}` : "Not a known priority, left empty");
  add("status", "Internal notes");
  add("subtype", c.subtypeCode ? `Type: ${String(c.subtypeCode)}` : "Not a type of this category, left empty");
  add("scope", c.scope ? `Area affected: ${String(c.scope)}` : "Not a known area, left empty");
  add("impact", c.impact ? `Impact: ${String(c.impact)}` : "Not a known impact, left empty");
  add("startAt", c.incidentStart ? `Start ${IST(c.incidentStart)}` : "Could not read the time");
  add("endAt", c.expectedEnd ? `End ${IST(c.expectedEnd)}` : "Could not read the time");
  add("checkBy", c.reviewDueAt ? `Check again by ${IST(c.reviewDueAt)}` : "Could not read the time");
  return out;
}
