import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Link from "next/link";
import { getDb, getCities } from "@cv/db";
import { categoryName } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadAlertRows } from "@/lib/alerts";
import { dims } from "@/lib/status";
import { cityName, hmz } from "@/lib/format";
import { AlertActions } from "@/components/alert-actions";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import { loadCategories } from "@/lib/categories";
import { FilterSearch, FilterSelect, ClearFilters } from "@/components/filters";
import { Card, Empty, ErrorBar, PageHead, Tabs, Tag, FilterBar } from "@/components/kit";

const TABS = ["Waiting for verification", "Waiting for approval", "Returned", "Rejected"];
const MATCH: Record<string, (k: string, g: string) => boolean> = {
  "Waiting for verification": (_k, g) => g === "verify", "Waiting for approval": (_k, g) => g === "approve",
  Returned: (k) => k === "returned", Rejected: (k) => k === "rejected",
};
const EMPTY: Record<string, string> = {
  "Waiting for verification": "Nothing to verify. New submissions appear here.",
  "Waiting for approval": "Nothing to approve. Verified items appear here.",
  Returned: "No items were sent back for changes.",
  Rejected: "No items were rejected.",
};

export default async function Review({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string; page?: string; size?: string; q?: string; city?: string; cat?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab ?? "") ? sp.tab! : TABS[0]!;
  const user = await requireUser();
  const now = new Date();
  const db = await getDb();
  const [every, categories, cityDocs] = await Promise.all([loadAlertRows(db, user, now, 1000, { cityName: sp.city || undefined, categoryCode: sp.cat || undefined, q: sp.q }), loadCategories(db), getCities(db)]);
  const q = (sp.q ?? "").trim().toLowerCase();
  const all = every.filter((r) => (!sp.city || r.item.cityName === sp.city) && (!sp.cat || r.item.categoryCode === sp.cat) && (!q || `${r.shown.title ?? ""} ${r.item.publicId}`.toLowerCase().includes(q)));
  const cityOpts = cityDocs.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code)).map((c) => [c.code, c.name] as [string, string]);
  const rows = all.filter((r) => MATCH[tab]!(r.status.key, r.status.group));
  const pg = paging(sp, rows.length);
  const counts = Object.fromEntries(TABS.map((t) => [t, all.filter((r) => MATCH[t]!(r.status.key, r.status.group)).length]));

  return (
    <>
      <PageHead title="Review queue" description="Every city vibe is checked by one person and approved by another before customers see it." />
      <ErrorBar>{sp.error}</ErrorBar>
      {every.capped && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Showing the newest 1,000 city vibes. Search or use the filters to find older ones.</p>}
      <Card flush>
        <div className="px-4 pt-1"><Tabs base="/city-vibe/review" tabs={TABS} current={tab} counts={counts} keep={{ q: sp.q, city: sp.city, cat: sp.cat }} /></div>
        <div className="px-4 pt-3"><FilterBar>
          <FilterSearch name="q" value={sp.q ?? ""} placeholder="Search by title or ID" />
          <FilterSelect name="city" value={sp.city ?? ""} label="City" options={[["", "All cities"], ...cityOpts]} />
          <FilterSelect name="cat" value={sp.cat ?? ""} label="Category" options={[["", "All categories"], ...categories.map((c) => [c.code, c.name] as [string, string])]} />
          <ClearFilters names={["q", "city", "cat"]} />
        </FilterBar></div>
        {rows.length === 0 ? <Empty title={sp.q || sp.city || sp.cat ? "No city vibes match these filters" : EMPTY[tab]!} /> : (
          <Table>
            <TableHeader><TableRow><TableHead className="w-px" /><TableHead>City Vibes ID</TableHead><TableHead>City Vibe</TableHead><TableHead className="hidden md:table-cell">City</TableHead><TableHead className="hidden sm:table-cell">Severity</TableHead><TableHead className="hidden lg:table-cell">Verification</TableHead><TableHead className="hidden lg:table-cell">Approval</TableHead><TableHead className="hidden md:table-cell">Check by</TableHead></TableRow></TableHeader>
            <TableBody>{slicePage(rows, pg).map((r) => { const d = dims(r.item, r.draft, r.status, now); return (
              <TableRow key={String(r.item._id)}>
                <TableCell><AlertActions row={r} role={user.role} now={now} back={`/city-vibe/review${sp.tab ? `?tab=${encodeURIComponent(sp.tab)}` : ""}`} /></TableCell>
                <TableCell className="font-mono text-xs font-semibold text-slate-700"><Link className="hover:underline" href={`/city-vibe/items/${r.item._id}`}>{r.item.publicId}</Link></TableCell>
                <TableCell className="min-w-36 whitespace-normal"><Link className="font-semibold text-sky-700 hover:underline" href={`/city-vibe/items/${r.item._id}`}>{String(r.shown.title ?? "Untitled draft")}</Link><div className="text-xs text-muted-foreground">{categoryName(r.item.categoryCode)}</div></TableCell>
                <TableCell className="hidden md:table-cell">{cityName(r.item.cityName)}</TableCell><TableCell className="hidden sm:table-cell"><Tag tone={d.severity.tone}>{d.severity.label}</Tag></TableCell>
                <TableCell className="hidden lg:table-cell"><Tag tone={d.verification.tone}>{d.verification.label}</Tag></TableCell><TableCell className="hidden lg:table-cell"><Tag tone={d.approval.tone}>{d.approval.label}</Tag></TableCell>
                <TableCell className="hidden md:table-cell">{r.shown.reviewDueAt ? hmz(r.shown.reviewDueAt) : "—"}</TableCell>
                
              </TableRow>); })}</TableBody>
          </Table>
        )}
        <Pager p={pg} noun="city vibes" />
      </Card>
    </>
  );
}
