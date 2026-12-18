import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getDb, getCities } from "@cv/db";
import { categoryName } from "@cv/domain";
import { loadCategories } from "@/lib/categories";
import { requireUser } from "@/lib/session";
import { loadAlertRows } from "@/lib/alerts";
import { dims } from "@/lib/status";
import { cityName, hmz } from "@/lib/format";
import { Card, ErrorBar, OkBar, Kpi, PageHead, Tag, Empty, FilterBar } from "@/components/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { listColumns, detailText, subtypeCode } from "@/lib/item-fields";
import { AlertActions } from "@/components/alert-actions";
import { BulkBar, RowBox, SelectAllBox } from "@/components/bulk-delete";
import { deleteManyAlerts } from "./actions";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import { FilterSearch, FilterSelect } from "@/components/filters";

const PUB = ["Live", "Scheduled", "Unpublished", "Paused", "Ended", "Re-verify"];

export default async function Items({ searchParams }: { searchParams: Promise<{ ok?: string; q?: string; city?: string; cat?: string; pub?: string; sub?: string; error?: string; page?: string; size?: string }> }) {
  const sp = await searchParams;
  const { q = "", city = "", cat = "", pub = "", sub = "" } = sp;
  const user = await requireUser();
  const now = new Date();
  const db = await getDb();
  const [all, categories, cityDocs] = await Promise.all([loadAlertRows(db, user, now, 1000, { cityName: city || undefined, categoryCode: cat || undefined, q }), loadCategories(db), getCities(db)]);
  const rows = all.map((r) => ({ r, d: dims(r.item, r.draft, r.status, now) })).filter(({ r, d }) =>
    (!q || `${r.shown.title ?? ""} ${r.item.publicId}`.toLowerCase().includes(q.toLowerCase())) &&
    (!city || r.item.cityName === city) && (!cat || r.item.categoryCode === cat) && (!sub || r.shown.subtypeCode === sub) && (!pub || d.publication.label === pub));
  const pg = paging(sp, rows.length);
  const cities = cityDocs.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code)).map((c) => c.code);
  const catDef = categories.find((c) => c.code === cat);
  const filtered = Boolean(q || city || (cat && !catDef) || pub || sub);
  const inCat = catDef ? all.filter((r) => r.item.categoryCode === catDef.code).map((r) => ({ r, d: dims(r.item, r.draft, r.status, now) })) : [];
  const cols = catDef ? listColumns(catDef.code, catDef.fields) : [];
  const base = catDef ? `/city-vibe/items?cat=${catDef.code}` : "";

  const canCreate = ["RESEARCHER", "SUPER_ADMIN"].includes(user.role);
  const isSuper = user.role === "SUPER_ADMIN";
  const canTick = (r: (typeof all)[number]) => isSuper || (user.role === "RESEARCHER" && r.draft.approvalState === "DRAFT" && !r.item.publishedRevisionId);
  const pageRows = slicePage(rows, pg);
  const anyTick = pageRows.some(({ r }) => canTick(r));
  const keep = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "error" && k !== "ok") as [string, string][]).toString();
  const backTo = `/city-vibe/items${keep ? `?${keep}` : ""}`;
  const H = { md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell" };
  return (
    <>
      <PageHead title={catDef ? catDef.name : "City Vibes"} description={catDef ? "Every city vibe in this category, with the details that matter for it." : "Every city vibe across all categories. Use the filters to narrow the list."}
        actions={canCreate ? <><Button asChild variant="outline"><Link href="/city-vibe/items/import">Import from Excel</Link></Button><Button asChild variant="default"><Link href={catDef ? `/city-vibe/items/new?cat=${catDef.code}` : "/city-vibe/items/new"}>{catDef ? `+ New ${catDef.name.toLowerCase()} city vibe` : "+ New city vibe"}</Link></Button></> : undefined} />
      <ErrorBar>{sp.error}</ErrorBar>
      <OkBar>{sp.ok}</OkBar>
      {all.capped && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Showing the newest 1,000 city vibes. Search or use the filters to find older ones.</p>}
      {catDef && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Live now" value={inCat.filter(({ d }) => d.publication.label === "Live").length} icon="monitoring" tone="green" />
          <Kpi label="Scheduled" value={inCat.filter(({ d }) => d.publication.label === "Scheduled").length} icon="schedule" />
          <Kpi label="In review" value={inCat.filter(({ d }) => d.approval.label === "Review").length} icon="review" tone="purple" />
          <Kpi label="Need re-verification" value={inCat.filter(({ r }) => r.status.key === "stale").length} icon="alert" tone="orange" />
        </div>
      )}
      {catDef && (
        <nav className="mb-3 flex gap-1 overflow-x-auto border-b" role="tablist" aria-label="Subtype">
          {[["", `All · ${inCat.length}`, !sub] as const, ...catDef.subtypes.map((n) => { const code = subtypeCode(n); const count = inCat.filter(({ r }) => r.shown.subtypeCode === code).length; return [code, `${n}${count ? ` · ${count}` : ""}`, sub === code] as const; })].map(([code, label, on]) => (
            <Link key={code || "all"} href={code ? `${base}&sub=${code}` : base} role="tab" aria-selected={on}
              className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors", on ? "border-brand-blue text-accent-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{label}</Link>
          ))}
        </nav>
      )}
      <Card flush>
        <div className="px-3 pt-3">
          <FilterBar>
            <FilterSearch name="q" value={q} placeholder="Search by title or ID" />
            <FilterSelect name="city" value={city} label="City" options={[["", "All cities"], ...cities.map((c) => [c, cityName(c)] as [string, string])]} />
            {!catDef && <FilterSelect name="cat" value={cat} label="Category" options={[["", "All categories"], ...categories.filter((c) => c.active || all.some((r) => r.item.categoryCode === c.code)).map((c) => [c.code, c.name] as [string, string])]} />}
            <FilterSelect name="pub" value={pub} label="Publication state" options={[["", "Any state"], ...PUB.map((p) => [p, p] as [string, string])]} />
            {filtered && <Button asChild variant="ghost" size="sm"><Link href={catDef ? base : "/city-vibe/items"}>Clear filters</Link></Button>}
          </FilterBar>
        </div>
        {rows.length === 0 ? (
          <Empty title={all.length ? "No city vibes match these filters" : "No city vibes yet"}>{all.length ? "Clear a filter to see more." : canCreate ? "Create the first city vibe, or wait for the automated inbox to find one." : "City Vibes will appear here once they are created."}</Empty>
        ) : (
          <>
          {anyTick && <BulkBar action={deleteManyAlerts} from={backTo} total={pageRows.filter(({ r }) => canTick(r)).length} everything={isSuper} />}
          <Table>
            <TableHeader><TableRow>{anyTick && <TableHead className="w-px pr-0"><SelectAllBox /></TableHead>}<TableHead className="w-px" /><TableHead>City Vibes ID</TableHead>
              <TableHead>City Vibe</TableHead><TableHead className={H.md}>City</TableHead>{cols.map((c) => <TableHead key={c.key} className={H.lg}>{c.label}</TableHead>)}<TableHead className="hidden sm:table-cell">Severity</TableHead><TableHead className={H.lg}>Verification</TableHead>{!catDef && <TableHead className={H.lg}>Approval</TableHead>}<TableHead className={H.xl}>Incident</TableHead><TableHead>Status</TableHead><TableHead className={H.md}>Check by</TableHead></TableRow></TableHeader>
            <TableBody>{pageRows.map(({ r, d }) => (
              <TableRow key={String(r.item._id)}>
                {anyTick && <TableCell className="pr-0">{canTick(r) ? <RowBox id={String(r.item._id)} label={String(r.shown.title ?? r.item.publicId)} /> : null}</TableCell>}
                <TableCell><AlertActions row={r} role={user.role} now={now} back={`/city-vibe/items${sp.cat ? `?cat=${sp.cat}` : ""}`} /></TableCell>
                <TableCell className="font-mono text-xs font-semibold text-slate-700"><Link className="hover:underline" href={`/city-vibe/items/${r.item._id}`}>{r.item.publicId}</Link></TableCell>
                <TableCell className="min-w-36 whitespace-normal"><Link className="font-semibold text-sky-700 hover:underline" href={`/city-vibe/items/${r.item._id}`}>{String(r.shown.title ?? "Untitled draft")}</Link><div className="text-xs text-muted-foreground">{categoryName(r.item.categoryCode)}</div></TableCell>
                <TableCell className={H.md}>{cityName(r.item.cityName)}</TableCell>
                {catDef && cols.map((c) => <TableCell key={c.key} className={H.lg}>{detailText((r.shown.details as Record<string, unknown> | undefined)?.[c.key])}</TableCell>)}
                <TableCell className="hidden sm:table-cell"><Tag tone={d.severity.tone}>{d.severity.label}</Tag></TableCell><TableCell className={H.lg}><Tag tone={d.verification.tone}>{d.verification.label}</Tag></TableCell>
                {!catDef && <TableCell className={H.lg}><Tag tone={d.approval.tone}>{d.approval.label}</Tag></TableCell>}<TableCell className={H.xl}><Tag tone={d.incident.tone}>{d.incident.label}</Tag></TableCell>
                <TableCell><Tag tone={d.publication.tone}>{d.publication.label}</Tag></TableCell><TableCell className={H.md}>{r.shown.reviewDueAt ? hmz(r.shown.reviewDueAt) : "—"}</TableCell>
                
              </TableRow>))}</TableBody>
          </Table>
          </>
        )}
        <Pager p={pg} noun="city vibes" />
      </Card>
    </>
  );
}
