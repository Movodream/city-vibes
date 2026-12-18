import Link from "next/link";
import { LuScanSearch, LuBadgeCheck, LuUndo2, LuCircleX, LuClock, LuChevronRight, LuCircleCheck } from "react-icons/lu";
import { getDb, getCities } from "@cv/db";
import { categoryName } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadAlertRows, ago, type AlertRow } from "@/lib/alerts";
import { dims } from "@/lib/status";
import { cityName, hmz } from "@/lib/format";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import { loadCategories } from "@/lib/categories";
import { FilterSearch, FilterSelect, ClearFilters } from "@/components/filters";
import { Empty, ErrorBar, FilterBar, PageHead, Tag } from "@/components/kit";
import { cn } from "@/lib/utils";

interface Lane { tab: string; short: string; icon: React.ElementType; tint: string; who: string[]; match: (k: string, g: string) => boolean; blurb: string; action: string; empty: string }
const LANES: Lane[] = [
  { tab: "Waiting for verification", short: "To verify", icon: LuScanSearch, tint: "bg-sky-100 text-sky-700", who: ["VERIFIER", "SUPER_ADMIN"], match: (_k, g) => g === "verify",
    blurb: "A researcher sent these in. Check each one is accurate and say how long it stays valid.", action: "Check it", empty: "Nothing to verify. New submissions appear here." },
  { tab: "Waiting for approval", short: "To approve", icon: LuBadgeCheck, tint: "bg-violet-100 text-violet-700", who: ["APPROVER", "SUPER_ADMIN"], match: (_k, g) => g === "approve",
    blurb: "Already verified. Approve to publish to the customer app, or reject.", action: "Approve it", empty: "Nothing to approve. Verified city vibes appear here." },
  { tab: "Returned", short: "Sent back", icon: LuUndo2, tint: "bg-amber-100 text-amber-700", who: ["RESEARCHER", "SUPER_ADMIN"], match: (k) => k === "returned",
    blurb: "Sent back to the researcher for changes. They fix it and submit again.", action: "Open", empty: "Nothing was sent back." },
  { tab: "Rejected", short: "Rejected", icon: LuCircleX, tint: "bg-rose-100 text-rose-700", who: [], match: (k) => k === "rejected",
    blurb: "Turned down. These stay on record and are never shown to customers.", action: "Open", empty: "Nothing was rejected." },
];

export default async function Review({ searchParams }: { searchParams: Promise<{ tab?: string; error?: string; page?: string; size?: string; q?: string; city?: string; cat?: string }> }) {
  const sp = await searchParams;
  const lane = LANES.find((l) => l.tab === sp.tab) ?? LANES[0]!;
  const user = await requireUser();
  const now = new Date();
  const db = await getDb();
  const [every, categories, cityDocs] = await Promise.all([loadAlertRows(db, user, now, 1000, { cityName: sp.city || undefined, categoryCode: sp.cat || undefined, q: sp.q }), loadCategories(db), getCities(db)]);
  const cityOpts = cityDocs.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code)).map((c) => [c.code, c.name] as [string, string]);
  const filtered = Boolean(sp.q || sp.city || sp.cat);
  // Oldest first: what has waited longest comes first.
  const waited = (r: AlertRow) => r.item.updatedAt.getTime();
  const rows = every.filter((r) => lane.match(r.status.key, r.status.group)).sort((a, b) => waited(a) - waited(b));
  const pg = paging(sp, rows.length);
  const count = (l: Lane) => every.filter((r) => l.match(r.status.key, r.status.group)).length;
  const mine = lane.who.includes(user.role);
  const keep = [sp.q && `q=${encodeURIComponent(sp.q)}`, sp.city && `city=${encodeURIComponent(sp.city)}`, sp.cat && `cat=${encodeURIComponent(sp.cat)}`].filter(Boolean).join("&");
  const href = (l: Lane, i: number) => { const qs = [i === 0 ? "" : `tab=${encodeURIComponent(l.tab)}`, keep].filter(Boolean).join("&"); return qs ? `/city-vibe/review?${qs}` : "/city-vibe/review"; };

  return (
    <>
      <PageHead title="Review queue" description="Every city vibe is checked by one person and approved by another before customers see it. Pick a stage to see what is waiting." />
      <ErrorBar>{sp.error}</ErrorBar>
      {every.capped && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Showing the newest 1,000 city vibes. Search or use the filters to find older ones.</p>}

      <nav aria-label="Review stages" className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {LANES.map((l, i) => {
          const on = l.tab === lane.tab, n = count(l), Ico = l.icon, yours = l.who.includes(user.role) && n > 0;
          return (
            <Link key={l.tab} href={href(l, i)} aria-current={on ? "page" : undefined}
              className={cn("flex items-center gap-3 rounded-2xl border bg-white p-3.5 transition-shadow hover:shadow-md sm:p-4", on && "border-brand-blue ring-2 ring-brand-blue/20")}>
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl [&_svg]:size-5", l.tint)}><Ico /></span>
              <span className="min-w-0">
                <span className="block text-2xl font-extrabold leading-none tabular-nums">{n}</span>
                <span className="mt-1 block truncate text-xs font-semibold text-muted-foreground">{l.short}</span>
              </span>
              {yours && <span className="ml-auto hidden rounded-full bg-brand-blue px-2 py-0.5 text-[11px] font-bold text-white sm:block">Your turn</span>}
            </Link>
          );
        })}
      </nav>

      <section className="rounded-2xl border bg-white">
        <div className="border-b px-4 py-3">
          <h2 className="text-base font-bold">{lane.tab}</h2>
          <p className="text-sm text-muted-foreground">{lane.blurb}{lane.who.length > 0 && !mine && <> You can look, but only {lane.who.includes("VERIFIER") && lane.short === "To verify" ? "a verifier" : lane.short === "To approve" ? "an approver" : "a researcher"} can act on these.</>}</p>
        </div>
        <div className="px-4 pt-3"><FilterBar>
          <FilterSearch name="q" value={sp.q ?? ""} placeholder="Search by title or ID" />
          <FilterSelect name="city" value={sp.city ?? ""} label="City" options={[["", "All cities"], ...cityOpts]} />
          <FilterSelect name="cat" value={sp.cat ?? ""} label="Category" options={[["", "All categories"], ...categories.map((c) => [c.code, c.name] as [string, string])]} />
          <ClearFilters names={["q", "city", "cat"]} />
        </FilterBar></div>

        {rows.length === 0 ? (
          <Empty title={filtered ? "No city vibes match these filters" : lane.empty} />
        ) : (
          <ul className="divide-y">
            {slicePage(rows, pg).map((r) => {
              const d = dims(r.item, r.draft, r.status, now);
              const due = r.shown.reviewDueAt ? new Date(r.shown.reviewDueAt) : null;
              const overdue = due !== null && due < now;
              const blurb = String(r.shown.flashText || r.shown.description || "");
              const verifiedBy = r.draft.verification.state === "VERIFIED";
              return (
                <li key={String(r.item._id)}>
                  <Link href={`/city-vibe/items/${r.item._id}`} className="group flex items-start gap-3 px-4 py-4 transition-colors hover:bg-muted/40 sm:gap-4">
                    <span className={cn("mt-1 h-10 w-1 shrink-0 rounded-full", d.severity.tone === "red" ? "bg-rose-500" : d.severity.tone === "orange" ? "bg-amber-500" : "bg-slate-300")} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-base font-bold leading-snug">{String(r.shown.title ?? "Untitled draft")}</span>
                        <Tag tone={d.severity.tone}>{d.severity.label}</Tag>
                      </span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{cityName(r.item.cityName)} · {categoryName(r.item.categoryCode)} · <span className="font-mono text-xs">{r.item.publicId}</span></span>
                      {blurb && <span className="mt-1.5 line-clamp-2 block text-sm text-slate-700">{blurb}</span>}
                      <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><LuClock className="size-3.5" />Waiting since {ago(r.item.updatedAt, now)}</span>
                        {lane.short === "To approve" && verifiedBy && <span className="inline-flex items-center gap-1 text-emerald-700"><LuCircleCheck className="size-3.5" />Verified</span>}
                        {due && <span className={cn(overdue && "font-semibold text-rose-700")}>{overdue ? "Check was due" : "Check again by"} {hmz(due)}</span>}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 self-center rounded-lg border px-3 py-1.5 text-sm font-semibold group-hover:border-brand-blue group-hover:text-brand-blue">
                      {mine ? lane.action : "View"}<LuChevronRight className="size-4" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <Pager p={pg} noun="city vibes" />
      </section>
    </>
  );
}
