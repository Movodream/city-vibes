import { getDb } from "@cv/db";
import { getUser } from "@/lib/session";
import { loadHistory, ACTION_TEXT } from "@/lib/history";

export const dynamic = "force-dynamic";

/** Neutralise spreadsheet formulas in user-entered text (=, +, -, @ at the start). */
const cell = (v: string) => {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return new Response("Sign in required", { status: 401 });
  const u = new URL(req.url).searchParams;
  const f = { action: u.get("action") ?? undefined, city: u.get("city") ?? undefined, from: u.get("from") ?? undefined, to: u.get("to") ?? undefined, q: u.get("q") ?? undefined };
  const db = await getDb();
  const lines = [["When (UTC)", "City Vibe", "Title", "Who", "What happened", "Reason"].map(cell).join(",")];
  for (let page = 1; page <= 20; page++) { // up to 1,000 rows per export
    const { rows, total } = await loadHistory(db, user, { ...f, page, size: 50 });
    for (const r of rows) lines.push([r.at.toISOString(), r.publicId, r.bulk ? r.bulk.map((b) => `${b.publicId} ${b.title}`).join("; ") : r.title, r.actor, ACTION_TEXT[r.action] ?? r.action, r.reason ?? ""].map(cell).join(","));
    if (page * 50 >= total) break;
  }
  return new Response(lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="city-vibe-history.csv"', "Cache-Control": "no-store" },
  });
}
