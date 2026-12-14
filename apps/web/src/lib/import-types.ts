export interface PreviewColumn { letter: string; header: string; field?: string; sample: string }
export interface PreviewRow { n: number; ref: string; cityName: string; categoryName: string; title: string; state: "ready" | "duplicate" | "skip"; reason?: string; todo: string[]; guessed: string[]; fields: { field: string; from: string; saved: string }[] }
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
  { key: "ref", label: "ID", to: "Reference ID", rule: "Kept as the reference ID on the city vibe, so you can match it back to your sheet." },
  { key: "info", label: "Information", to: "Short text and Description", rule: "First sentences (150 characters) become the short text. The full text (1000 characters) becomes the description." },
  { key: "action", label: "Recommended action", to: "Action for the reader", rule: "Cut to 300 characters." },
  { key: "location", label: "Location / area", to: "Description (“Where: …”)", rule: "Added to the description unless it is just the city name." },
  { key: "when", label: "Date & time", to: "Start, end and display window", rule: "Reads “14 Dec, 18:30” and “14 Dec, 11:00–19:00”. A time that is not written is left empty." },
  { key: "priority", label: "Priority", to: "Urgency and Severity", rule: "High = P1 / High, Medium = P2 / Moderate, Low = P3 / Low." },
  { key: "evidenceType", label: "Evidence type", to: "Evidence: issuer", rule: "Who published the source." },
  { key: "url1", label: "Source URL 1", to: "Evidence link", rule: "Also the official or ticket link (Events) or offer link (Sales)." },
  { key: "url2", label: "Source URL 2", to: "Second evidence link", rule: "Added as an additional source." },
  { key: "published", label: "Source published / updated", to: "Evidence: when it was seen", rule: "If missing, the import time is used and flagged." },
  { key: "status", label: "Status", to: "Internal notes", rule: "Kept as text. It does not change the draft’s status." },
];
