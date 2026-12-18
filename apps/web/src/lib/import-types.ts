export interface PreviewColumn { letter: string; header: string; field?: string; sample: string }
export interface PreviewRow { n: number; cityName: string; categoryName: string; title: string; state: "ready" | "duplicate" | "skip"; reason?: string; todo: string[]; guessed: string[]; fields: { field: string; from: string; saved: string }[] }
export interface ImportState {
  error?: string;
  preview?: { sheet: string; headerRow: number; columns: PreviewColumn[]; rows: PreviewRow[]; raw: string };
  done?: { created: { n: number; title: string; id: string; publicId: string }[]; duplicate: number; failed: { title: string; error: string }[] };
}

/** What each recognised column becomes. Shown to the user before anything is imported. */
export const FIELD_SPECS: { key: string; label: string; required?: boolean; to: string; rule: string }[] = [
  { key: "city", label: "City", required: true, to: "City", rule: "Matched by name to a city in Settings. Unknown cities are skipped." },
  { key: "category", label: "Category", required: true, to: "Category", rule: "Must match a category in Settings." },
  { key: "title", label: "Headline", required: true, to: "Title", rule: "Cut to 70 characters." },
  { key: "info", label: "Information", to: "Short and Full description", rule: "First sentences (150 characters) become the short description. The full text (1000 characters) becomes the description." },
  { key: "location", label: "Location / area", to: "Description (“Where: …”)", rule: "Added to the description unless it is just the city name." },
  { key: "when", label: "Date & time", to: "Start, end and display window", rule: "Reads “14 Dec, 18:30” and “14 Dec, 11:00–19:00”. A time that is not written is left empty." },
  { key: "priority", label: "Priority", to: "Urgency and Severity", rule: "High = P1 / High, Medium = P2 / Moderate, Low = P3 / Low." },
  { key: "subtype", label: "Type", to: "Type", rule: "Must be one of the types of that category. Unknown types are left empty." },
  { key: "flash", label: "Short description", to: "Short description", rule: "Up to 150 characters." },
  { key: "full", label: "Full description", to: "Full description", rule: "Up to 1000 characters." },
  { key: "scope", label: "Area affected", to: "Area affected", rule: "Citywide, Locality, Place / venue, Road or Transit route." },
  { key: "places", label: "Place or location name", to: "Place or location name", rule: "Separate several with commas." },
  { key: "impact", label: "Impact", to: "Impact", rule: "Information, Opportunity, Delay, Restricted, Closed or Unsafe." },
  { key: "travel", label: "Affects travel", to: "Affects travel", rule: "Yes or No." },
  { key: "startAt", label: "Starts", to: "Start time", rule: "Written like “14 Dec 2026, 18:30”. India time." },
  { key: "endAt", label: "Expected end", to: "Expected end", rule: "Same format as Starts. Leave empty if not known." },
  { key: "endReason", label: "Why is the end unknown", to: "Why the end is unknown", rule: "Needed when there is no expected end." },
  { key: "checkBy", label: "Check again by", to: "Check-again time", rule: "Same format as Starts. The city vibe hides if it is not re-checked by then." },
  { key: "severity", label: "Severity", to: "Severity", rule: "Info, Low, Moderate, High or Critical." },
  { key: "notes", label: "Internal notes", to: "Internal notes", rule: "Staff-only. Customers never see these." },
  { key: "status", label: "Status", to: "Internal notes", rule: "Kept as text. It does not change the draft’s status." },
];
