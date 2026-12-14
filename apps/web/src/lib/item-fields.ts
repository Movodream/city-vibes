// Client-safe field definitions for the six-step item editor.
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
export const subtypeCode = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");

export interface DetailField { key: string; label: string }
const f = (label: string, key = slug(label)): DetailField => ({ key, label });

/** Category-specific fields from the design reference. Traffic keys match the validated schema. */
export const DETAIL_FIELDS: Record<string, DetailField[]> = {
  EVENTS: ["Event / venue ID", "Event start", "Event end", "Entry / crowd / access status", "Official or ticket link"].map((l) => f(l)),
  SALES: ["Merchant / POI", "Offer validity end", "Discount description", "Terms & eligible stores/products", "Offer link"].map((l) => f(l)),
  TRAFFIC: [f("Road / junction ID", "roadIds"), f("Direction", "direction"), f("Restriction", "restriction"), f("Affected vehicles", "affectedVehicles"), f("Alternate access", "alternateAccess"), f("Supported delay estimate", "delayEstimate")],
  WEATHER: ["Warning ID", "Hazard type", "Affected district", "Source warning level", "Observation / forecast time", "Source expiry", "Official precautions"].map((l) => f(l)),
  TRANSIT: ["Mode", "Operator", "Service / flight / train ID", "Terminal / station / route ID", "Confirmed revised timing", "Alternative"].map((l) => f(l)),
  CIVIC: ["Issuing authority", "Order number", "Effective dates", "Affected services", "Geographic scope", "Exemptions"].map((l) => f(l)),
  SECURITY: ["Authoritative notice", "Impact area", "Restrictions", "Verified public guidance"].map((l) => f(l)),
  NEWS: ["Responsible authority", "Affected service", "Practical impact", "Verified restoration status / estimate"].map((l) => f(l)),
};

export const SCOPE_OPTS: [string, string][] = [["CITYWIDE", "Citywide"], ["LOCALITY", "Locality"], ["POI", "Place / venue"], ["ROAD", "Road"], ["TRANSIT_ROUTE", "Transit route"]];
export const IMPACT_OPTS: [string, string][] = [["INFO", "Information"], ["OPPORTUNITY", "Opportunity"], ["DELAY", "Delay"], ["RESTRICTED", "Restricted"], ["CLOSED", "Closed"], ["UNSAFE", "Unsafe"]];
export const SEVERITY_OPTS: [string, string][] = [["INFO", "Info"], ["LOW", "Low"], ["MODERATE", "Moderate"], ["HIGH", "High"], ["CRITICAL", "Critical"]];
export const PRIORITY_OPTS = ["P0", "P1", "P2", "P3"];
export const AUDIENCE_OPTS: [string, string][] = [["ALL", "All travellers"], ["VISITORS", "Visitors"], ["RESIDENTS", "Residents"], ["TRIP_RELEVANT", "Trip relevant"]];
export const ENTRY_OPTS = ["MANUAL", "API", "HYBRID"];

export const STEPS = ["Identification", "Location & impact", "Scheduling", "Presentation", "Evidence", "Governance"] as const;

/** Which two category-specific details appear as columns on that category's list (indexes into DETAIL_FIELDS). */
const LIST_IDX: Record<string, [number, number]> = {
  EVENTS: [0, 1], SALES: [0, 1], TRAFFIC: [0, 2], WEATHER: [1, 3], TRANSIT: [0, 2], CIVIC: [0, 1], SECURITY: [1, 2], NEWS: [0, 1],
};
export const listColumns = (cat: string, fields: DetailField[]): DetailField[] => (LIST_IDX[cat] ?? [0, 1]).map((i) => fields[i]).filter((x): x is DetailField => Boolean(x));

/** A category as the screens use it: name, types, and the extra details it asks for. */
export interface CategoryDef { code: string; name: string; subtypes: string[]; fields: DetailField[]; builtin: boolean; active: boolean }
/** Extra details that a fixed rule checks, so they cannot be renamed or removed. */
export const FIELDS_LOCKED = (code: string) => code === "TRAFFIC";

/** Stored detail values can be strings or lists; show them as plain text. */
export const detailText = (v: unknown): string => (Array.isArray(v) ? v.join(", ") : v == null || v === "" ? "—" : String(v));
