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
  const action = new URL(req.url).searchParams.get("action") ?? undefined;
  const db = await getDb();
  const lines = [["When (UTC)", "Alert", "Title", "Who", "What happened", "Reason"].map(cell).join(",")];
  let before: Date | undefined;
  for (let page = 0; page < 20; page++) { // up to 1,000 rows per export
    const { rows, next } = await loadHistory(db, user, { action, before, limit: 50 });
    for (const r of rows) lines.push([r.at.toISOString(), r.publicId, r.title, r.actor, ACTION_TEXT[r.action] ?? r.action, r.reason ?? ""].map(cell).join(","));
    if (!next) break;
    before = next;
  }
  return new Response(lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="city-vibe-history.csv"', "Cache-Control": "no-store" },
  });
}
