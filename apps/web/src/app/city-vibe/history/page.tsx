import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getDb, getCities } from "@cv/db";
import { requireUser } from "@/lib/session";
import { loadHistory, historyCount, ACTION_TEXT } from "@/lib/history";
import { hm, dmy, cityName } from "@/lib/format";
import { Pop } from "@/components/pop";
import { Card, Details, Empty, FilterBar, PageHead } from "@/components/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "@/components/pager";
import { paging } from "@/lib/paginate";
import { FilterSelect, FilterSearch, FilterDate, ClearFilters } from "@/components/filters";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ action?: string; page?: string; size?: string; city?: string; from?: string; to?: string; q?: string }> }) {
  const sp = await searchParams;
  const action = sp.action ?? "";
  const user = await requireUser();
  const db = await getDb();
  const f = { action: action || undefined, city: sp.city || undefined, from: sp.from || undefined, to: sp.to || undefined, q: sp.q || undefined };
  const [total, cityDocs] = await Promise.all([historyCount(db, user, f), getCities(db)]);
  const mine = cityDocs.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code));
  const pg = paging(sp, total);
  const { rows } = await loadHistory(db, user, { ...f, page: pg.page, size: pg.size });
  const qs = (o: Record<string, string | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v) p.set(k, v); const s = p.toString(); return s ? `?${s}` : ""; };

  return (
    <>
      <PageHead title="History" description="Every change to every city vibe is recorded here and cannot be edited."
        actions={<Button asChild variant="outline"><a href={`/city-vibe/history/export${qs({ ...f })}`}>Download CSV</a></Button>} />
      <Card flush>
        <div className="px-3 pt-3"><FilterBar><FilterSearch name="q" value={sp.q ?? ""} placeholder="Search city vibe ID, title or reason" /><FilterSelect name="city" value={sp.city ?? ""} label="City" options={[["", "All cities"], ...mine.map((c) => [c.code, c.name] as [string, string])]} /><FilterSelect name="action" value={action} label="What happened" options={[["", "Everything"], ...Object.entries(ACTION_TEXT)]} /><label className="flex items-center gap-1.5 text-sm text-muted-foreground">From <FilterDate name="from" value={sp.from ?? ""} /></label><label className="flex items-center gap-1.5 text-sm text-muted-foreground">To <FilterDate name="to" value={sp.to ?? ""} /></label><ClearFilters names={["q", "city", "action", "from", "to"]} /></FilterBar></div>
        {rows.length === 0 ? <Empty title={Object.values(f).some(Boolean) ? "No activity matches these filters" : "No activity yet"}>{Object.values(f).some(Boolean) ? "Try a wider date range or clear the filters." : "Changes appear here as soon as someone creates or reviews a city vibe."}</Empty> : (
          <Table>
            <TableHeader><TableRow><TableHead className="w-px" /><TableHead>When (IST)</TableHead><TableHead>City Vibe</TableHead><TableHead className="hidden sm:table-cell">What happened</TableHead><TableHead className="hidden md:table-cell">Who</TableHead><TableHead className="hidden lg:table-cell">Note</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell><div className="flex justify-start"><Pop label="View" title={ACTION_TEXT[r.action] ?? r.action} description={`${r.publicId} · ${dmy(r.at)} ${hm(r.at)} IST`} size={r.bulk ? "lg" : undefined}>
                  <div className="grid gap-4"><Details items={r.bulk ? [["Done by", r.actor], ["When (IST)", `${dmy(r.at)} · ${hm(r.at)}`], ["Removed", `${r.bulk.length} city vibe${r.bulk.length === 1 ? "" : "s"}`]] : [["City Vibe", `${r.publicId}${r.title ? ` · ${r.title}` : ""}`], ["Done by", r.actor], ["When (IST)", `${dmy(r.at)} · ${hm(r.at)}`], ["Note", r.reason ?? ""]]} />
                    {r.bulk && <div className="max-h-72 overflow-auto rounded-lg border"><Table><TableHeader><TableRow><TableHead>ID</TableHead><TableHead>City vibe</TableHead><TableHead>City</TableHead><TableHead>What happened before</TableHead></TableRow></TableHeader><TableBody>{r.bulk.map((b) => <TableRow key={b.publicId}><TableCell className="font-mono text-xs">{b.publicId}</TableCell><TableCell className="whitespace-normal">{b.title}</TableCell><TableCell>{cityName(b.cityName)}</TableCell><TableCell className="min-w-56 whitespace-normal text-xs text-muted-foreground">{b.steps.length ? b.steps.map((st) => `${ACTION_TEXT[st.action] ?? st.action} (${st.by}, ${dmy(st.at)} ${hm(st.at)})`).join(" → ") : "—"}</TableCell></TableRow>)}</TableBody></Table></div>}
                    <p className="text-xs text-muted-foreground">History is a permanent record, so it can’t be edited or deleted.</p>
                    {!r.bulk && <div className="flex justify-start"><Button asChild variant="default"><Link href={`/city-vibe/items/${r.itemId}`}>Open the city vibe</Link></Button></div>}</div></Pop></div></TableCell>
                <TableCell className="whitespace-normal">{dmy(r.at)}<span className="hidden sm:inline"> · </span><span className="block text-xs text-muted-foreground sm:inline sm:text-sm sm:text-inherit">{hm(r.at)}</span></TableCell>
                <TableCell className="max-w-44 whitespace-normal [overflow-wrap:anywhere] sm:max-w-none">{r.bulk ? <span className="font-semibold">{r.publicId}</span> : <Link className="font-semibold text-sky-700 hover:underline" href={`/city-vibe/items/${r.itemId}`}>{r.publicId}</Link>}<div className="text-xs text-muted-foreground">{r.bulk ? r.bulk.slice(0, 2).map((b) => b.title).join(", ") + (r.bulk.length > 2 ? ` and ${r.bulk.length - 2} more` : "") : r.title}</div><div className="mt-0.5 text-xs font-semibold sm:hidden">{ACTION_TEXT[r.action] ?? r.action}</div></TableCell>
                <TableCell className="hidden sm:table-cell">{ACTION_TEXT[r.action] ?? r.action}</TableCell><TableCell className="hidden md:table-cell">{r.actor}</TableCell><TableCell className="hidden lg:table-cell whitespace-normal">{r.reason ? `“${r.reason}”` : "—"}</TableCell>
                
              </TableRow>))}</TableBody>
          </Table>
        )}
        <Pager p={pg} noun="events" />
      </Card>
    </>
  );
}
