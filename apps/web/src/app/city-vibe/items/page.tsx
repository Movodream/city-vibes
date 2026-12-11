import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getDb } from "@cv/db";
import { CATALOG, categoryName } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadAlertRows } from "@/lib/alerts";
import { dims } from "@/lib/status";
import { cityName, hmz } from "@/lib/format";
import { Card, Kpi, PageHead, Tag, Empty } from "@/components/kit";
import { listColumns, detailText, subtypeCode } from "@/lib/item-fields";
import { FilterSearch, FilterSelect } from "@/components/filters";

const PUB = ["Live", "Scheduled", "Unpublished", "Paused", "Ended", "Re-verify"];

export default async function Items({ searchParams }: { searchParams: Promise<{ q?: string; city?: string; cat?: string; pub?: string; sub?: string }> }) {
  const { q = "", city = "", cat = "", pub = "", sub = "" } = await searchParams;
  const user = await requireUser();
  const now = new Date();
  const all = await loadAlertRows(await getDb(), user, now, 200);
  const rows = all.map((r) => ({ r, d: dims(r.item, r.draft, r.status, now) })).filter(({ r, d }) =>
    (!q || `${r.shown.title ?? ""} ${r.item.publicId}`.toLowerCase().includes(q.toLowerCase())) &&
    (!city || r.item.cityId === city) && (!cat || r.item.categoryCode === cat) && (!sub || r.shown.subtypeCode === sub) && (!pub || d.publication.label === pub));
  const cities = [...new Set(all.map((r) => r.item.cityId))];
  const catDef = CATALOG.find((c) => c.code === cat);
  const filtered = Boolean(q || city || (cat && !catDef) || pub || sub);
  const inCat = catDef ? all.filter((r) => r.item.categoryCode === catDef.code).map((r) => ({ r, d: dims(r.item, r.draft, r.status, now) })) : [];
  const cols = catDef ? listColumns(catDef.code) : [];
  const base = catDef ? `/city-vibe/items?cat=${catDef.code}` : "";

  return (
    <>
      <PageHead title={catDef ? catDef.name : "All city items"}
        actions={["RESEARCHER", "SUPER_ADMIN"].includes(user.role) ? <Button asChild variant="default"><Link href={catDef ? `/city-vibe/items/new?cat=${catDef.code}` : "/city-vibe/items/new"}>{catDef ? `+ New ${catDef.name.toLowerCase()} item` : "+ Create item"}</Link></Button> : undefined} />
      {catDef && (
        <div className="grid kpis">
          <Kpi label="Live now" value={inCat.filter(({ d }) => d.publication.label === "Live").length} icon="monitoring" tone="green" />
          <Kpi label="Scheduled" value={inCat.filter(({ d }) => d.publication.label === "Scheduled").length} icon="schedule" />
          <Kpi label="In review" value={inCat.filter(({ d }) => d.approval.label === "Review").length} icon="review" tone="purple" />
          <Kpi label="Need re-verification" value={inCat.filter(({ r }) => r.status.key === "stale").length} icon="alert" tone="orange" />
        </div>
      )}
      {catDef && (
        <div className="tabs" role="tablist" aria-label="Subtype">
          <Link href={base} role="tab" aria-selected={!sub} className={!sub ? "active" : ""}>All · {inCat.length}</Link>
          {catDef.subtypes.map((n) => { const code = subtypeCode(n); const count = inCat.filter(({ r }) => r.shown.subtypeCode === code).length; return (
            <Link key={code} href={`${base}&sub=${code}`} role="tab" aria-selected={sub === code} className={sub === code ? "active" : ""}>{n}{count ? ` · ${count}` : ""}</Link>); })}
        </div>
      )}
      <Card title={catDef ? "Records" : "City intelligence records"}>
        <div className="filters">
          <FilterSearch name="q" value={q} placeholder="Search title or ID" />
          <FilterSelect name="city" value={city} label="City" options={[["", "All cities"], ...cities.map((c) => [c, cityName(c)] as [string, string])]} />
          {!catDef && <FilterSelect name="cat" value={cat} label="Category" options={[["", "All categories"], ...CATALOG.map((c) => [c.code, c.name] as [string, string])]} />}
          <FilterSelect name="pub" value={pub} label="Publication state" options={[["", "All publication states"], ...PUB.map((p) => [p, p] as [string, string])]} />
        </div>
        {rows.length === 0 ? (
          <Empty title={all.length ? "No records match these filters" : "No city items yet"}>{all.length ? "Clear a filter to see more." : "Create the first item to see it here."}</Empty>
        ) : (
          <div className="tablewrap"><table>
            {catDef ? (
              <thead><tr><th>Item</th><th>City</th>{cols.map((c) => <th key={c.key}>{c.label}</th>)}<th>Severity</th><th>Verification</th><th>Incident</th><th>Publication</th><th>Review due</th></tr></thead>
            ) : (
              <thead><tr><th>Item / category</th><th>City</th><th>Severity</th><th>Verification</th><th>Approval</th><th>Incident</th><th>Publication</th><th>Review due</th></tr></thead>
            )}
            <tbody>{rows.map(({ r, d }) => (
              <tr key={String(r.item._id)}>
                <td><Link className="tablelink" href={`/city-vibe/items/${r.item._id}`}>{String(r.shown.title ?? "Untitled draft")}</Link><div className="tiny">{r.item.publicId} · {categoryName(r.item.categoryCode)}</div></td>
                <td>{cityName(r.item.cityId)}</td>
                {catDef && cols.map((c) => <td key={c.key}>{detailText((r.shown.details as Record<string, unknown> | undefined)?.[c.key])}</td>)}
                <td><Tag tone={d.severity.tone}>{d.severity.label}</Tag></td><td><Tag tone={d.verification.tone}>{d.verification.label}</Tag></td>
                {!catDef && <td><Tag tone={d.approval.tone}>{d.approval.label}</Tag></td>}<td><Tag tone={d.incident.tone}>{d.incident.label}</Tag></td>
                <td><Tag tone={d.publication.tone}>{d.publication.label}</Tag></td><td>{r.shown.reviewDueAt ? hmz(r.shown.reviewDueAt) : "—"}</td>
              </tr>))}</tbody>
          </table></div>
        )}
        <div className="row" style={{ justifyContent: "space-between", marginTop: 18 }}>
          {filtered && <Button asChild variant="outline" size="sm"><Link href="/city-vibe/items">Clear filters</Link></Button>}
        </div>
      </Card>
    </>
  );
}
