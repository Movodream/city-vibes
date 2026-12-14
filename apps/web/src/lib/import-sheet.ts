import "server-only";
import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import readXlsxFile from "read-excel-file/node";
import { submitContent, policyIssues, type CategoryPolicy } from "@cv/domain";
import type { CategoryDef } from "./item-fields";

const ZONE = "Asia/Kolkata";
export const MAX_ROWS = 300;
export const MAX_BYTES = 5 * 1024 * 1024;

/** Column names we recognise (case and spacing ignored). Extra columns are ignored. */
const ALIASES: Record<string, string[]> = {
  ref: ["id", "ref", "reference id"], city: ["city"], category: ["category"],
  title: ["city vibe / headline", "headline", "title", "city vibe"], location: ["location / area", "location", "area"],
  when: ["applicable date & time (ist)", "applicable date & time", "date & time", "date"], status: ["status"], priority: ["priority"],
  info: ["verified or reported information", "information", "description", "details"], action: ["recommended action", "action"],
  evidenceType: ["evidence type", "issuer", "source type"], url1: ["source url 1", "source url", "url"], url2: ["source url 2"],
  published: ["source published / updated", "source published", "published"],
};
export interface SheetColumn { letter: string; header: string; field?: string; sample: string }
const letter = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
export type RawRow = Record<string, string>;
const cellText = (c: unknown) => (c instanceof Date ? DateTime.fromJSDate(c).setZone(ZONE).toFormat("d LLL yyyy, HH:mm") : String(c ?? "").trim());

export class ImportError extends Error {}

/** Finds the sheet and header row that hold City, Category and Headline, and returns its rows by field name. */
export async function readSheet(buf: Buffer): Promise<{ sheet: string; headerRow: number; columns: SheetColumn[]; rows: RawRow[] }> {
  let sheets: { sheet: string; data: unknown[][] }[];
  try { sheets = (await readXlsxFile(buf)) as unknown as typeof sheets; } catch { throw new ImportError("This file couldn’t be read. Save it as an Excel .xlsx file and try again."); }
  for (const { sheet, data } of sheets) {
    for (let h = 0; h < Math.min(20, data.length); h++) {
      const cols: Record<string, number> = {};
      (data[h] ?? []).forEach((c, i) => { const n = norm(c); for (const [field, names] of Object.entries(ALIASES)) if (cols[field] === undefined && names.includes(n)) cols[field] = i; });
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
const isUrl = (u: string) => /^https?:\/\/\S+$/i.test(u);

const FRIENDLY: Record<string, string> = {
  title: "Headline", flashText: "Short text", description: "Full description", subtypeCode: "Type", incidentStart: "Start time", reviewDueAt: "Check-again time",
  windows: "Display window (from / until)", linkedLocationIds: "Place or location", evidence: "Source details", expectedEnd: "Expected end", expectedEndReason: "Expected end or reason", scope: "Area affected", impact: "Impact", details: "Category details",
};

export interface City { code: string; name: string }
export interface MapCtx { cities: City[]; categories: CategoryDef[]; policies: Map<string, CategoryPolicy>; now: Date }
export interface MappedRow {
  n: number; ref: string; cityName: string; categoryName: string; title: string; key: string;
  skip?: string; todo: string[]; guessed: string[]; content?: Record<string, unknown>;
}

const PRIORITY: Record<string, string> = { high: "P1", medium: "P2", low: "P3" };
const SEVERITY: Record<string, string> = { high: "HIGH", medium: "MODERATE", low: "LOW" };

export function mapRow(raw: RawRow, n: number, ctx: MapCtx): MappedRow {
  const base = { n, ref: raw.ref ?? "", cityName: raw.city ?? "", categoryName: raw.category ?? "", title: raw.title ?? "", key: "", todo: [] as string[], guessed: [] as string[] };
  const city = ctx.cities.find((c) => norm(c.name) === norm(raw.city) || c.code.toLowerCase() === norm(raw.city));
  const cat = ctx.categories.find((c) => norm(c.name) === norm(raw.category) || c.code.toLowerCase() === norm(raw.category));
  if (!raw.title) return { ...base, skip: "No headline" };
  if (!city) return { ...base, skip: `City “${raw.city || "—"}” isn’t set up. Add it in Settings first.` };
  if (!cat) return { ...base, skip: `Category “${raw.category || "—"}” isn’t a category in Settings` };
  const key = createHash("sha1").update(`${city.code}|${cat.code}|${norm(raw.title)}`).digest("hex").slice(0, 24);
  const policy = ctx.policies.get(cat.code)!; // for the source-expiry rule below
  const now = ctx.now;
  const guessed: string[] = [];

  const title = cut(raw.title, 70);
  if (title !== raw.title) guessed.push("The headline was shortened to 70 characters");
  const info = raw.info ?? "";
  const loc = raw.location ?? "";
  const when = parseWhen(raw.when ?? "", DateTime.fromJSDate(now).setZone(ZONE).year);
  const start = when?.start?.toUTC().toJSDate();
  const end = when?.end?.toUTC().toJSDate();
  const pub = parseWhen(raw.published ?? "", DateTime.fromJSDate(now).setZone(ZONE).year);
  const observedAt = (pub?.start ?? pub?.dateOnly)?.toUTC().toJSDate();
  if (when?.extraTimes) guessed.push("The sheet lists more than one time. Only the first was used");

  const url1 = raw.url1 && isUrl(raw.url1) ? raw.url1 : undefined;
  const url2 = raw.url2 && isUrl(raw.url2) ? raw.url2 : undefined;
  // Only what the sheet says. A missing issuer, link or published time stays empty and is listed as still to fill in.
  const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));
  const evidence = [clean({ issuer: raw.evidenceType, url: url1, observedAt }), url2 ? clean({ issuer: raw.evidenceType, url: url2, observedAt }) : {}].filter((e) => Object.keys(e).length > 0);

  const dt = (d?: DateTime) => (d ? d.toFormat("d LLL yyyy, HH:mm") : undefined);
  const details: Record<string, unknown> = {};
  if (cat.code === "EVENTS") { if (when?.start) details.event_start = dt(when.start); if (when?.end) details.event_end = dt(when.end); if (url1) details.official_or_ticket_link = url1; }
  if (cat.code === "SALES" && url1) details.offer_link = url1;
  if (cat.code === "TRAFFIC") details.roadIds = [];

  const pr = norm(raw.priority);
  const content: Record<string, unknown> = {
    cityName: city.code, categoryCode: cat.code,
    title, externalRef: raw.ref ? cut(raw.ref, 60) : undefined, flashText: info ? firstSentences(info, 150) : undefined, description: cut([info, loc && norm(loc) !== norm(city.name) ? `Where: ${loc}` : ""].filter(Boolean).join("\n\n"), 1000) || undefined, actionText: raw.action ? cut(raw.action, 300) : undefined,
    linkedLocationIds: [],
    incidentStart: start, expectedEnd: end ?? (start || when ? null : undefined),
    timezone: ZONE, windows: start && end && end > start ? [{ start, end }] : [],
    severity: SEVERITY[pr], priority: PRIORITY[pr],
    details, evidence, entryMode: "MANUAL",
    internalNotes: cut([
      "Imported from Excel. Check every detail against the source before verifying.",
      loc && `Location in the sheet: ${loc}`, raw.when && `Date and time in the sheet: “${raw.when}”`, raw.status && `Status in the sheet: ${raw.status}`, raw.published && `Source published or updated: “${raw.published}”`,
      raw.evidenceType && `Evidence type: ${raw.evidenceType}`, ...guessed,
    ].filter(Boolean).join("\n"), 2000),
  };
  for (const k of Object.keys(content)) if (content[k] === undefined) delete content[k];

  // What is still missing before this can be submitted for verification.
  const todo = new Set<string>();
  const parsed = submitContent.safeParse(content);
  if (!parsed.success) for (const i of parsed.error.issues) todo.add(FRIENDLY[String(i.path[0])] ?? String(i.path[0]));
  for (const k of Object.keys(policyIssues({ expectedEnd: (content.expectedEnd as Date | null) ?? null, reviewDueAt: (content.reviewDueAt as Date | undefined) ?? now, evidence: [{ expiresAt: null }] }, policy))) todo.add(FRIENDLY[k] ?? (k.includes("expires") ? "Source expiry" : k));
  if (!start && raw.when) todo.add("Start time");
  return { ...base, key, todo: [...todo], guessed, content };
}

const IST = (d: unknown) => (d instanceof Date ? DateTime.fromJSDate(d).setZone(ZONE).toFormat("d LLL, HH:mm") : "");
const clip = (t: string, n = 90) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
/** For one mapped row: what each Excel cell became. */
export function describeRow(raw: RawRow, c: Record<string, unknown>): { field: string; from: string; saved: string }[] {
  const ev = (c.evidence as { issuer?: string; url?: string; observedAt?: Date }[]) ?? [];
  const out: { field: string; from: string; saved: string }[] = [];
  const add = (key: string, saved: string) => { if (raw[key]) out.push({ field: key, from: clip(raw[key]), saved }); };
  add("ref", "Reference ID");
  add("city", String(c.cityName));
  add("category", String(c.categoryCode));
  add("title", clip(String(c.title)));
  add("info", c.flashText ? `Short text: ${clip(String(c.flashText), 60)}` : "");
  add("action", clip(String(c.actionText ?? "")));
  add("location", "Added to the description");
  add("when", [c.incidentStart ? `Start ${IST(c.incidentStart)}` : "No start time", c.expectedEnd ? `End ${IST(c.expectedEnd)}` : "no end time"].join(", "));
  add("priority", c.priority ? `${c.priority} · ${String(c.severity).toLowerCase()}` : "Not a known priority, left empty");
  add("evidenceType", ev[0]?.issuer ?? "");
  add("url1", ev[0]?.url ? "Evidence link" : "Not a valid link, left empty");
  add("url2", ev[1]?.url ? "Second evidence link" : "Not a valid link, left empty");
  add("published", ev[0]?.observedAt ? IST(ev[0].observedAt) : "Not a readable date, left empty");
  add("status", "Internal notes");
  return out;
}
