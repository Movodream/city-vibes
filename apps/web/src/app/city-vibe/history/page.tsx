import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getDb } from "@cv/db";
import { requireUser } from "@/lib/session";
import { loadHistory, ACTION_TEXT } from "@/lib/history";
import { hm, dmy } from "@/lib/format";
import { Card, Empty, PageHead } from "@/components/kit";
import { FilterSelect } from "@/components/filters";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ action?: string; before?: string }> }) {
  const { action = "", before } = await searchParams;
  const user = await requireUser();
  const b = before ? new Date(before) : undefined;
  const { rows, next } = await loadHistory(await getDb(), user, { action: action || undefined, before: b && !Number.isNaN(b.getTime()) ? b : undefined });
  const qs = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v) p.set(k, v); const s = p.toString(); return s ? `?${s}` : ""; };

  return (
    <>
      <PageHead title="History & audit"
        actions={<Button asChild variant="outline"><a href={`/city-vibe/history/export${qs({ action: action || undefined })}`}>Export CSV</a></Button>} />
      <Card title="Immutable audit trail">
        <div className="filters"><FilterSelect name="action" value={action} label="Action" options={[["", "All actions"], ...Object.entries(ACTION_TEXT)]} /></div>
        {rows.length === 0 ? <Empty title="No activity yet">Every change to every item is recorded here and can’t be edited.</Empty> : (
          <div className="tablewrap"><table>
            <thead><tr><th>Time IST</th><th>Record</th><th>Action</th><th>Actor</th><th>Details</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td>{dmy(r.at)} · {hm(r.at)}</td>
                <td><Link className="tablelink" href={`/city-vibe/items/${r.itemId}`}>{r.publicId}</Link><div className="tiny">{r.title}</div></td>
                <td>{ACTION_TEXT[r.action] ?? r.action}</td><td>{r.actor}</td><td style={{ whiteSpace: "normal" }}>{r.reason ? `“${r.reason}”` : "—"}</td>
              </tr>))}</tbody>
          </table></div>
        )}
        {next && <div style={{ marginTop: 16 }}><Button asChild variant="outline" size="sm"><Link href={`/city-vibe/history${qs({ action: action || undefined, before: next.toISOString() })}`}>Show older</Link></Button></div>}
      </Card>
    </>
  );
}
