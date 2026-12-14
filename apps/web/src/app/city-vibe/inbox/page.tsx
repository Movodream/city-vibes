import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb, getCities, listInbox, type InboxState, listFeedSources, pollSource, dismissRecord, draftFromRecord, ValidationFailed, ForbiddenError, NotFoundError } from "@cv/db";
import { requireUser } from "@/lib/session";
import { ago } from "@/lib/alerts";
import { cityName } from "@/lib/format";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "@/components/pager";
import { paging } from "@/lib/paginate";
import { FilterSearch, FilterSelect, ClearFilters } from "@/components/filters";
import { Pop } from "@/components/pop";
import { Card, Details, Empty, ErrorBar, OkBar, PageHead, Tag, FilterBar } from "@/components/kit";

const back = (o: { error?: string; ok?: string } = {}) => redirect(`/city-vibe/inbox${o.error ? `?error=${encodeURIComponent(o.error)}` : o.ok ? `?ok=${encodeURIComponent(o.ok)}` : ""}`);
const fail = (e: unknown) => {
  if (e instanceof ValidationFailed) return Object.values(e.fieldErrors).flat().join(". ");
  if (e instanceof ForbiddenError || e instanceof NotFoundError) return e.message;
  throw e;
};

async function fetchNow() {
  "use server";
  const user = await requireUser();
  if (!["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role)) back({ error: "Only a manager can fetch sources" });
  const db = await getDb();
  let fetched = 0, relevant = 0, drafted = 0, error = "";
  for (const s of (await listFeedSources(db)).filter((x) => x.active)) {
    const r = await pollSource(db, s);
    fetched += r.fetched; relevant += r.relevant; drafted += r.drafted; error ||= r.error ?? "";
  }
  back(error ? { error: `Could not read the source: ${error}` } : { ok: `Checked ${fetched} new warnings: ${relevant} for your cities, ${drafted} sent to review.` });
}
async function dismiss(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await dismissRecord(await getDb(), user, String(fd.get("id"))); } catch (e) { msg = fail(e); }
  back(msg ? { error: msg } : {});
}
async function draft(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "", to = "";
  try { to = (await draftFromRecord(await getDb(), user, String(fd.get("id")))).id; } catch (e) { msg = fail(e); }
  if (to) redirect(`/city-vibe/items/${to}/edit`);
  back({ error: msg });
}

const SEV: Record<string, "red" | "orange" | "purple" | "gray"> = { Extreme: "red", Severe: "red", Moderate: "orange", Minor: "gray" };
const STATE: Record<string, { label: string; tone: "green" | "orange" | "gray" | "red" }> = {
  NEW: { label: "Needs a decision", tone: "orange" }, DRAFTED: { label: "Sent to review", tone: "green" },
  DISMISSED: { label: "Dismissed", tone: "gray" }, CANCELLED: { label: "Cancelled by source", tone: "red" },
};

export default async function Inbox({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; page?: string; size?: string; state?: string; city?: string; sev?: string; q?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const db = await getDb();
  const size = paging(sp, 0).size;
  const f = { state: (["NEW", "DRAFTED", "DISMISSED", "CANCELLED"].includes(sp.state ?? "") ? sp.state : undefined) as InboxState | undefined, cityName: sp.city || undefined, severity: sp.sev || undefined, q: sp.q || undefined };
  const first = await listInbox(db, user, { ...f, skip: 0, limit: 1 });
  const pg = paging(sp, first.total);
  const [{ rows }, sources, cityDocs] = await Promise.all([listInbox(db, user, { ...f, skip: pg.skip, limit: size }), listFeedSources(db), getCities(db)]);
  const mine = cityDocs.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code));
  const filtered = Object.values(f).some(Boolean);
  const now = new Date();
  const manager = ["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);
  const canTriage = ["RESEARCHER", "CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);

  return (
    <>
      <PageHead title="Automated inbox" description="Official weather warnings found automatically. Create a draft to send one through review, or dismiss it."
        actions={manager ? <form action={fetchNow}><Button variant="outline">Check for new warnings</Button></form> : undefined} />
      <ErrorBar>{sp.error}</ErrorBar>
      <OkBar>{sp.ok}</OkBar>

      <Card title="Where official warnings come from" flush action={manager ? <Button asChild variant="outline" size="sm"><Link href="/city-vibe/masters?tab=Sources">Manage sources</Link></Button> : undefined}>
        <Table>
          <TableHeader><TableRow><TableHead>Source</TableHead><TableHead>Status</TableHead><TableHead className="hidden md:table-cell">Last checked</TableHead><TableHead className="hidden lg:table-cell">Newest warning</TableHead><TableHead className="hidden lg:table-cell">Checks every</TableHead></TableRow></TableHeader>
          <TableBody>{sources.map((s) => (
            <TableRow key={String(s._id)}>
              <TableCell className="min-w-40 whitespace-normal"><strong>{s.name}</strong><div className="text-xs text-muted-foreground">{s.cityNames.length >= 11 ? "All go-live cities" : s.cityNames.map(cityName).join(", ")}</div></TableCell>
              <TableCell className="whitespace-normal">{!s.active ? <Tag tone="gray">Off</Tag> : s.fetchStatus === "OK" ? <Tag tone="green">Working</Tag> : s.fetchStatus === "FAILED" ? <Tag tone="red">Not working</Tag> : <Tag tone="gray">Not checked yet</Tag>}
                {s.lastError && <div className="mt-1 text-xs text-rose-700">{s.lastError}</div>}</TableCell>
              <TableCell className="hidden md:table-cell">{s.lastFetchedAt ? ago(s.lastFetchedAt, now) : "—"}</TableCell>
              <TableCell className="hidden lg:table-cell">{s.lastSourceUpdatedAt ? ago(s.lastSourceUpdatedAt, now) : "—"}</TableCell>
              <TableCell className="hidden lg:table-cell">{s.pollMinutes} min</TableCell>
            </TableRow>))}</TableBody>
        </Table>
      </Card>

      <Card title="Warnings found for your cities" className="mt-4" flush>
        <div className="px-4 pt-3"><FilterBar>
          <FilterSearch name="q" value={sp.q ?? ""} placeholder="Search warning, area or source" />
          <FilterSelect name="state" value={f.state ?? ""} label="Status" options={[["", "Any status"], ...Object.entries(STATE).map(([k, v]) => [k, v.label] as [string, string])]} />
          <FilterSelect name="city" value={sp.city ?? ""} label="City" options={[["", "All cities"], ...mine.map((c) => [c.code, c.name] as [string, string])]} />
          <FilterSelect name="sev" value={sp.sev ?? ""} label="Severity" options={[["", "Any severity"], ["Extreme", "Extreme"], ["Severe", "Severe"], ["Moderate", "Moderate"], ["Minor", "Minor"]]} />
          <ClearFilters names={["q", "state", "city", "sev"]} />
        </FilterBar></div>
        {rows.length === 0 ? <Empty title={filtered ? "No warnings match these filters" : "No alerts found yet"}>{filtered ? "Try different filters or clear them." : "New warnings from the sources above appear here within a few minutes."}</Empty> : (
          <Table>
            <TableHeader><TableRow><TableHead className="w-px" /><TableHead>Warning</TableHead><TableHead className="hidden sm:table-cell">Severity</TableHead><TableHead className="hidden lg:table-cell">Area</TableHead><TableHead className="hidden md:table-cell">Valid until</TableHead><TableHead className="hidden sm:table-cell">Status</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map((r) => {
              const st = STATE[r.state]!; const over = r.cap.expires && r.cap.expires < now;
              return (
                <TableRow key={String(r._id)}>
                <TableCell className="whitespace-normal">
                    <div className="flex flex-wrap justify-start gap-1.5">
                      <Pop label="View" title={r.cap.event} description={`${r.cap.sender} · ${cityName(r.cityName)}`} size="md">
                        <div className="grid gap-4">
                          <Details items={[["Headline", r.cap.headline], ["Severity", r.cap.severity], ["Urgency", r.cap.urgency], ["Certainty", r.cap.certainty], ["Area", r.cap.areaDesc], ["Sent", r.cap.sent.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })], ["Expires", r.cap.expires ? r.cap.expires.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : ""], ["Found by", r.matchedBy === "POLYGON" ? "Map area" : "City name"]]} />
                          <Details items={[["What is happening", r.cap.description], ["What to do", r.cap.instruction]]} />
                          <a href={r.capUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-sky-700 hover:underline">Open the official alert ↗</a>
                        </div>
                      </Pop>
                      {r.itemId ? <Button asChild variant="outline" size="sm"><Link href={`/city-vibe/items/${r.itemId}`}>Open {r.publicId}</Link></Button>
                        : canTriage && r.state === "NEW" && !over ? (<>
                          <form action={draft}><input type="hidden" name="id" value={String(r._id)} /><Button variant="default" size="sm">Create draft</Button></form>
                          <form action={dismiss}><input type="hidden" name="id" value={String(r._id)} /><Button variant="outline" size="sm">Dismiss</Button></form>
                        </>) : null}
                    </div>
                  </TableCell>
                  <TableCell className="min-w-40 max-w-[15rem] whitespace-normal [overflow-wrap:anywhere] sm:min-w-72 sm:max-w-none">
                    <strong>{r.cap.event}</strong> <span className="sm:hidden"><Tag tone={st.tone}>{st.label}</Tag></span><div className="text-xs text-muted-foreground">{r.cap.headline}</div>
                    <div className="text-xs text-muted-foreground">{r.cap.sender} · {ago(r.cap.sent, now)}{r.versions > 1 ? ` · updated ${r.versions - 1}×` : ""} · <a href={r.capUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline">Official alert ↗</a></div>
                    {r.note && <div className="text-xs text-amber-700">{r.note}</div>}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell"><Tag tone={SEV[r.cap.severity] ?? "gray"}>{r.cap.severity}</Tag></TableCell>
                  <TableCell className="hidden lg:table-cell whitespace-normal">{r.cap.areaDesc.slice(0, 70)}</TableCell>
                  <TableCell className="hidden md:table-cell">{r.cap.expires ? (over ? <Tag tone="gray">Expired</Tag> : r.cap.expires.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })) : "—"}</TableCell>
                  <TableCell className="hidden sm:table-cell"><Tag tone={st.tone}>{st.label}</Tag></TableCell>
                  
                </TableRow>);
            })}</TableBody>
          </Table>
        )}
        <Pager p={pg} noun="warnings" />
      </Card>
    </>
  );
}
