import writeXlsxFile from "write-excel-file/node";
import { DateTime } from "luxon";
import { getDb, getCities } from "@cv/db";
import { getUser } from "@/lib/session";
import { loadCategories, activeOnly } from "@/lib/categories";
import { SCOPE_OPTS, IMPACT_OPTS, SEVERITY_OPTS, PRIORITY_OPTS } from "@/lib/item-fields";

export const dynamic = "force-dynamic";

type Cell = { value: string; fontWeight?: "bold"; backgroundColor?: string; wrap?: boolean; alignVertical?: "top" };
const head = (value: string): Cell => ({ value, fontWeight: "bold", backgroundColor: "#DCEBFF" });
const band = (value: string): Cell => ({ value, fontWeight: "bold", backgroundColor: "#EDE7FF" });
const plain = (value = ""): Cell => ({ value });

/** A ready-to-fill Excel sheet: one column for every field in the new city vibe form, in the same order as its steps, using this site's real cities, categories and details. */
export async function GET() {
  const user = await getUser();
  if (!user) return new Response("Sign in required", { status: 401 });
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(user.role)) return new Response("Not allowed", { status: 403 });
  const db = await getDb();
  const [cities, cats] = await Promise.all([getCities(db), loadCategories(db).then(activeOnly)]);
  const details = [...new Map(cats.flatMap((c) => c.fields).map((f) => [f.key, f])).values()];
  const stamp = (d: DateTime) => d.toFormat("d LLL yyyy, HH:mm");
  const day = DateTime.now().setZone("Asia/Kolkata").plus({ days: 1 }).startOf("day");
  const city = cities[0]?.name ?? "Mumbai";
  const traffic = cats.find((c) => c.code === "TRAFFIC"), events = cats.find((c) => c.code === "EVENTS");

  // [group, column title, value for each of the two example rows]
  type Col = { group: string; title: string; width: number; v: [string, string] };
  const cols: Col[] = [
    { group: "Identification", title: "City", width: 16, v: [city, city] },
    { group: "", title: "Category", width: 22, v: [traffic?.name ?? cats[0]?.name ?? "", events?.name ?? cats[1]?.name ?? ""] },
    { group: "", title: "Type", width: 20, v: [traffic?.subtypes[1] ?? traffic?.subtypes[0] ?? "", events?.subtypes[0] ?? ""] },
    { group: "", title: "City Vibe / Headline", width: 48, v: ["SAMPLE: delete this row. One lane closed near the main junction", "SAMPLE: delete this row. Open-air music night"] },
    { group: "", title: "Short description", width: 44, v: ["One lane closed for repair work. Expect delays this evening.", "Free open-air music night at the city park."] },
    { group: "", title: "Full description", width: 60, v: ["Traffic police say one lane is closed for repair work. Expect delays through the evening. Use the service road if you can.", "Free entry. Gates open at 5 PM. Bring a mat or a folding chair."] },
    ...details.map((f, i): Col => ({ group: i === 0 ? "Category details (fill only those of the row's category)" : "", title: f.label, width: 24, v: [
      traffic?.fields.some((x) => x.key === f.key) ? (f.key === "roadIds" ? "NH-48, Link Road" : f.key === "restriction" ? "One lane closed" : "") : "",
      events?.fields.some((x) => x.key === f.key) ? (f.key === "event_start" ? stamp(day.set({ hour: 18 })) : f.key === "event_end" ? stamp(day.set({ hour: 22 })) : f.key.includes("venue") ? "City Park" : "") : "",
    ] })),
    { group: "Location & impact", title: "Area affected", width: 16, v: ["Road", "Place / venue"] },
    { group: "", title: "Place or location name", width: 26, v: ["Main junction", "City Park"] },
    { group: "", title: "Impact", width: 14, v: ["Delay", "Opportunity"] },
    { group: "", title: "Affects travel", width: 14, v: ["Yes", "No"] },
    { group: "Scheduling", title: "Starts", width: 22, v: [stamp(day.set({ hour: 9 })), stamp(day.set({ hour: 18 }))] },
    { group: "", title: "Expected end", width: 22, v: [stamp(day.set({ hour: 20 })), stamp(day.set({ hour: 22 }))] },
    { group: "", title: "Why is the end unknown", width: 26, v: ["", ""] },
    { group: "", title: "Check again by", width: 22, v: [stamp(day.set({ hour: 15 })), stamp(day.set({ hour: 20 }))] },
    { group: "Presentation", title: "Severity", width: 12, v: ["Moderate", "Info"] },
    { group: "", title: "Priority", width: 10, v: ["P2", "P3"] },
    { group: "Governance", title: "Internal notes", width: 40, v: ["Staff-only note. Customers never see this.", ""] },
  ];
  const sheet1 = [cols.map((c) => band(c.group)), cols.map((c) => head(c.title)), ...[0, 1].map((r) => cols.map((c) => plain(c.v[r])))];

  const help: Cell[][] = [
    [head("How to fill the City Vibes sheet")],
    ...[
      "1. Keep the two heading rows as they are. Only City, Category and City Vibe / Headline are required. Every other column is optional.",
      "2. Delete the two SAMPLE rows, then add one city vibe per row. Up to 300 rows and 5 MB.",
      "3. City, Category, Type, Area affected, Impact and Severity must match the lists on the “Valid values” sheet, written the same way.",
      "4. Dates and times: write them like “14 Dec 2026, 18:30” (India time). In Excel you can also type a real date and time.",
      "5. Category details: fill only the columns that belong to that row’s category, for example Road / junction ID and Restriction for Traffic. Leave the rest empty.",
      "6. Why is the end unknown: only needed when Expected end is empty.",
      "7. Affects travel: Yes or No. Priority: P0, P1, P2 or P3.",
      "8. Anything you leave empty is left empty in the draft. You can finish it in the form. Every row becomes a draft that a person still verifies and approves before customers see it.",
      "9. Save as an Excel .xlsx file, then use Import from Excel in City Vibes.",
    ].map((t) => [{ value: t, wrap: true, alignVertical: "top" as const }]),
  ];
  const n = Math.max(cities.length, ...cats.map((c) => c.subtypes.length), SCOPE_OPTS.length, IMPACT_OPTS.length, SEVERITY_OPTS.length, PRIORITY_OPTS.length);
  const lists: [string, string[]][] = [
    ["Cities", cities.map((c) => c.name)], ["Categories", cats.map((c) => c.name)],
    ...cats.map((c): [string, string[]] => [`Types: ${c.name}`, c.subtypes]),
    ["Area affected", SCOPE_OPTS.map((o) => o[1])], ["Impact", IMPACT_OPTS.map((o) => o[1])], ["Severity", SEVERITY_OPTS.map((o) => o[1])], ["Priority", PRIORITY_OPTS],
  ];
  const valid = [lists.map(([t]) => head(t)), ...Array.from({ length: Math.max(n, ...lists.map(([, v]) => v.length)) }, (_, i) => lists.map(([, v]) => plain(v[i])))];

  const buf = await writeXlsxFile([
    { sheet: "City Vibes", data: sheet1, columns: cols.map((c) => ({ width: c.width })), stickyRowsCount: 2 },
    { sheet: "How to fill", data: help, columns: [{ width: 120 }] },
    { sheet: "Valid values", data: valid, columns: lists.map(() => ({ width: 24 })) },
  ]).toBuffer();
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="city-vibes-import-sample.xlsx"', "Cache-Control": "no-store" } });
}
