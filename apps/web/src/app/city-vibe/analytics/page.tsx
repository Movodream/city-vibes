import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { getDb, getBoard } from "@cv/db";
import { CATALOG } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadAlertRows } from "@/lib/alerts";
import { dims } from "@/lib/status";
import { TZ } from "@/lib/format";
import { Card, Kpi, PageHead, Tag, type TagTone } from "@/components/kit";

export default async function Analytics() {
  const user = await requireUser();
  if (user.role === "RESEARCHER") redirect("/city-vibe");
  const db = await getDb();
  const now = new Date();
  const [rows, board] = await Promise.all([loadAlertRows(db, user, now, 500), getBoard(db, user, DateTime.now().setZone(TZ).toFormat("yyyy-LL-dd"))]);
  const done = board.filter((b) => b.done).length;
  const pct = board.length ? Math.round((done / board.length) * 100) : 0;
  const pending = rows.filter((r) => r.status.group === "verify" || r.status.group === "approve").length;
  const stale = rows.filter((r) => r.status.key === "stale" || r.status.key === "source").length;
  const failures = board.reduce((n, b) => n + (b.log?.checks ?? []).filter((c) => c.result === "SOURCE_UNAVAILABLE").length, 0);
  const cats = CATALOG.map((c) => ({ name: c.name, n: rows.filter((r) => r.item.categoryCode === c.code).length }));
  const max = Math.max(1, ...cats.map((c) => c.n));
  const states: [string, TagTone][] = [["Live", "green"], ["Scheduled", "blue"], ["Unpublished", "gray"], ["Paused", "orange"], ["Ended", "gray"]];
  const counts = new Map<string, number>();
  for (const r of rows) { const l = dims(r.item, r.draft, r.status, now).publication.label; counts.set(l, (counts.get(l) ?? 0) + 1); }

  return (
    <>
      <PageHead title="Operational analytics" />
      <div className="grid kpis">
        <Kpi label="Monitoring coverage" value={board.length ? `${pct}%` : "—"} icon="monitoring" />
        <Kpi label="Pending reviews" value={pending} icon="review" tone="purple" />
        <Kpi label="Need re-verification" value={stale} icon="check" tone="green" />
        <Kpi label="Source errors" value={failures} icon="alert" tone="orange" />
      </div>
      <div className="grid equal">
        <Card title="Items by category">
          <div className="bars">{cats.map((c) => (
            <div className="barrow" key={c.name} style={{ gridTemplateColumns: "160px 1fr 30px" }}><span>{c.name}</span><div className="bartrack"><span style={{ width: `${(c.n / max) * 100}%` }} /></div><strong>{c.n}</strong></div>
          ))}</div>
        </Card>
        <Card title="Publication states">
          <div className="tablewrap"><table>
            <thead><tr><th>Status</th><th>Count</th></tr></thead>
            <tbody>{states.map(([l, t]) => <tr key={l}><td><Tag tone={t}>{l}</Tag></td><td>{counts.get(l) ?? 0}</td></tr>)}</tbody>
          </table></div>
        </Card>
      </div>
    </>
  );
}
