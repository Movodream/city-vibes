import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb, listInbox, listFeedSources, pollSource, dismissRecord, draftFromRecord, ValidationFailed, ForbiddenError, NotFoundError } from "@cv/db";
import { requireUser } from "@/lib/session";
import { ago } from "@/lib/alerts";
import { Card, Empty, ErrorBar, OkBar, PageHead, Tag } from "@/components/kit";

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
  back(error ? { error: `Could not read the source: ${error}` } : { ok: `Checked ${fetched} new alerts: ${relevant} for your cities, ${drafted} sent to review.` });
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

export default async function Inbox({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const db = await getDb();
  const [rows, sources] = await Promise.all([listInbox(db, user), listFeedSources(db)]);
  const now = new Date();
  const manager = ["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);
  const canTriage = ["RESEARCHER", "CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);

  return (
    <>
      <PageHead title="Automated inbox" actions={manager ? <form action={fetchNow}><Button variant="outline">Fetch now</Button></form> : undefined} />
      <ErrorBar>{sp.error}</ErrorBar>
      <OkBar>{sp.ok}</OkBar>

      <Card title="Sources">
        <div className="tablewrap"><table>
          <thead><tr><th>Source</th><th>Status</th><th>Last checked</th><th>Newest alert</th><th>Every</th></tr></thead>
          <tbody>{sources.map((s) => (
            <tr key={String(s._id)}>
              <td><strong>{s.name}</strong><div className="tiny">{s.cityIds.join(", ")}</div></td>
              <td>{!s.active ? <Tag tone="gray">Off</Tag> : s.fetchStatus === "OK" ? <Tag tone="green">Working</Tag> : s.fetchStatus === "FAILED" ? <Tag tone="red">Failing</Tag> : <Tag tone="gray">Not checked yet</Tag>}
                {s.lastError && <div className="tiny" style={{ color: "#b42318" }}>{s.lastError}</div>}</td>
              <td>{s.lastFetchedAt ? ago(s.lastFetchedAt, now) : "—"}</td>
              <td>{s.lastSourceUpdatedAt ? ago(s.lastSourceUpdatedAt, now) : "—"}</td>
              <td>{s.pollMinutes} min</td>
            </tr>))}</tbody>
        </table></div>
      </Card>

      <div className="spacer" />
      <Card title="Alerts for your cities">
        {rows.length === 0 ? <Empty title="No alerts for your cities yet" /> : (
          <div className="tablewrap"><table>
            <thead><tr><th>Alert</th><th>Severity</th><th>Area</th><th>Valid until</th><th>Status</th><th /></tr></thead>
            <tbody>{rows.map((r) => {
              const st = STATE[r.state]!; const over = r.cap.expires && r.cap.expires < now;
              return (
                <tr key={String(r._id)}>
                  <td style={{ whiteSpace: "normal", minWidth: 280 }}>
                    <strong>{r.cap.event}</strong><div className="tiny">{r.cap.headline}</div>
                    <div className="tiny">{r.cap.sender} · {ago(r.cap.sent, now)}{r.versions > 1 ? ` · version ${r.versions}` : ""} · <a href={r.capUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#147ec1" }}>Official alert ↗</a></div>
                    {r.note && <div className="tiny" style={{ color: "#b45309" }}>{r.note}</div>}
                  </td>
                  <td><Tag tone={SEV[r.cap.severity] ?? "gray"}>{r.cap.severity}</Tag></td>
                  <td style={{ whiteSpace: "normal" }}>{r.cap.areaDesc.slice(0, 70)}</td>
                  <td>{r.cap.expires ? (over ? <Tag tone="gray">Expired</Tag> : r.cap.expires.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })) : "—"}</td>
                  <td><Tag tone={st.tone}>{st.label}</Tag></td>
                  <td>
                    {r.itemId ? <Button asChild variant="outline" size="sm"><Link href={`/city-vibe/items/${r.itemId}`}>{r.publicId}</Link></Button>
                      : canTriage && r.state === "NEW" && !over ? (
                        <div className="row" style={{ gap: 6 }}>
                          <form action={draft}><input type="hidden" name="id" value={String(r._id)} /><Button variant="default" size="sm">Create draft</Button></form>
                          <form action={dismiss}><input type="hidden" name="id" value={String(r._id)} /><Button variant="outline" size="sm">Dismiss</Button></form>
                        </div>) : null}
                  </td>
                </tr>);
            })}</tbody>
          </table></div>
        )}
      </Card>
    </>
  );
}
