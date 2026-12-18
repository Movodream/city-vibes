// Client-safe field definitions for the six-step item editor.
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
export const subtypeCode = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");

export interface DetailField { key: string; label: string }
const f = (label: string, key = slug(label)): DetailField => ({ key, label });

/** Category-specific fields from the design reference. Traffic keys match the validated schema. */
export const DETAIL_FIELDS: Record<string, DetailField[]> = {
  EVENTS: ["Event / venue ID", "Event start", "Event end"].map((l) => f(l)),
  SALES: ["Merchant / POI", "Offer validity end", "Discount description"].map((l) => f(l)),
  TRAFFIC: [f("Road / junction ID", "roadIds"), f("Restriction", "restriction")],
  WEATHER: [], // no extra details: the headline, description and times say everything
  TRANSIT: ["Mode", "Service / flight / train ID", "Terminal / station / route ID"].map((l) => f(l)),
  CIVIC: [], // no extra details
  SECURITY: [], // no extra details
  NEWS: [], // no extra details
};

export const SCOPE_OPTS: [string, string][] = [["CITYWIDE", "Citywide"], ["LOCALITY", "Locality"], ["POI", "Place / venue"], ["ROAD", "Road"], ["TRANSIT_ROUTE", "Transit route"]];
export const IMPACT_OPTS: [string, string][] = [["INFO", "Information"], ["OPPORTUNITY", "Opportunity"], ["DELAY", "Delay"], ["RESTRICTED", "Restricted"], ["CLOSED", "Closed"], ["UNSAFE", "Unsafe"]];
export const SEVERITY_OPTS: [string, string][] = [["INFO", "Info"], ["LOW", "Low"], ["MODERATE", "Moderate"], ["HIGH", "High"], ["CRITICAL", "Critical"]];
export const PRIORITY_OPTS = ["P0", "P1", "P2", "P3"];

export const STEPS = ["Identification", "Location & impact", "Scheduling", "Presentation", "Governance"] as const;

/** Which two category-specific details appear as columns on that category's list (indexes into DETAIL_FIELDS). */
const LIST_IDX: Record<string, [number, number]> = {
  EVENTS: [0, 1], SALES: [0, 1], TRAFFIC: [0, 1], TRANSIT: [0, 2],
};
export const listColumns = (cat: string, fields: DetailField[]): DetailField[] => (LIST_IDX[cat] ?? [0, 1]).map((i) => fields[i]).filter((x): x is DetailField => Boolean(x));

/** A category as the screens use it: name, types, and the extra details it asks for. */
export interface CategoryDef { code: string; name: string; subtypes: string[]; fields: DetailField[]; builtin: boolean; active: boolean }
/** Extra details that a fixed rule checks, so they cannot be renamed or removed. */
export const FIELDS_LOCKED = (code: string) => code === "TRAFFIC";

/** Stored detail values can be strings or lists; show them as plain text. */
/** Detail fields that hold a date and time. The editor shows the clock-style picker for them. */
export const TIME_FIELDS = new Set(["event_start", "event_end"]);
const LOCAL_DT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const prettyDt = (v: string) => {
  const m = LOCAL_DT.exec(v); if (!m) return v;
  const h = Number(m[4]);
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}, ${h % 12 || 12}:${m[5]} ${h >= 12 ? "PM" : "AM"}`;
};
export const detailText = (v: unknown): string => (Array.isArray(v) ? v.join(", ") : v == null || v === "" ? "—" : prettyDt(String(v)));
