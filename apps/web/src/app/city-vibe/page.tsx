import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { getDb, getBoard, listControls, createControl, liftControl, ValidationFailed, ForbiddenError, NotFoundError, type ControlScope } from "@cv/db";
import { CATALOG, categoryName } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadAlertRows, type AlertRow } from "@/lib/alerts";
import { loadHistory, ACTION_TEXT } from "@/lib/history";
import { dims } from "@/lib/status";
import { TZ, cityName, hm, hmz } from "@/lib/format";
import { Card, ErrorBar, Kpi, PageHead, Tag, Empty } from "@/components/kit";
import { FilterSelect } from "@/components/filters";

const dueAt = (r: AlertRow) => (r.shown.reviewDueAt ? new Date(r.shown.reviewDueAt) : null);
const SCOPES: [ControlScope, string][] = [["CITY", "Whole city"], ["CATEGORY", "One category"], ["GLOBAL", "Everything, every city"]];

const fail = (e: unknown) => {
  if (e instanceof ValidationFailed) return Object.values(e.fieldErrors).flat().join(". ");
  if (e instanceof ForbiddenError || e instanceof NotFoundError) return e.message;
  throw e;
};

async function withdraw(fd: FormData) {
  "use server";
  const user = await requireUser();
  const scope = String(fd.get("scope")) as ControlScope;
  let msg = "";
  try {
    await createControl(await getDb(), { id: user.id, role: user.role, cityIds: user.cityIds, name: user.name }, {
      scope, cityId: String(fd.get("cityId") ?? "") || undefined, categoryCode: String(fd.get("categoryCode") ?? "") || undefined, reason: String(fd.get("reason") ?? ""),
    });
  } catch (e) { msg = fail(e); }
  redirect(msg ? `/city-vibe?error=${encodeURIComponent(msg)}` : "/city-vibe");
}

async function lift(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await liftControl(await getDb(), { id: user.id, role: user.role, cityIds: user.cityIds, name: user.name }, String(fd.get("id")), String(fd.get("reason") ?? "")); } catch (e) { msg = fail(e); }
  redirect(msg ? `/city-vibe?error=${encodeURIComponent(msg)}` : "/city-vibe");
}

export default async function Overview({ searchParams }: { searchParams: Promise<{ city?: string; error?: string }> }) {
  const { city = "", error } = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const now = new Date();
  const [all, board, hb, controls, failedJobs, pendingJobs, recent] = await Promise.all([
    loadAlertRows(db, user, now, 200),
    getBoard(db, user, DateTime.now().setZone(TZ).toFormat("yyyy-LL-dd")),
    db.collection<{ _id: string; at: Date }>("worker_heartbeat").findOne({ _id: "main" }),
    listControls(db, 20),
    db.collection("outbox_events").countDocuments({ state: "failed" }),
    db.collection("outbox_events").countDocuments({ state: "pending" }),
    loadHistory(db, user, { limit: 6 }),
  ]);
  const scoped = all.filter((r) => !city || r.item.cityId === city);
  const open = scoped.filter((r) => r.status.group !== "other");
  const live = scoped.filter((r) => r.status.group === "live");
  const scheduled = scoped.filter((r) => dims(r.item, r.draft, r.status, now).publication.label === "Scheduled");
  const inReview = scoped.filter((r) => r.status.group === "verify" || r.status.group === "approve");
  const soon = open.filter((r) => { const d = dueAt(r); return d && d > now && d.getTime() - now.getTime() <= 45 * 60_000; });
  const stale = scoped.filter((r) => r.status.key === "stale");
  const done = board.filter((b) => b.done).length;

  const queue = [...open].sort((a, b) => (dueAt(a)?.getTime() ?? Infinity) - (dueAt(b)?.getTime() ?? Infinity)).slice(0, 6);
  const attention = [
    ...scoped.filter((r) => r.status.group === "attention").map((r) => ({ r, tag: r.status.key === "failed" ? ["Failed", "red"] : ["Needs action", "red"] }) as const),
    ...soon.map((r) => ({ r, tag: ["Due soon", "orange"] }) as const),
  ].filter((x, i, a) => a.findIndex((y) => y.r.item.publicId === x.r.item.publicId) === i).slice(0, 5);

  const workerAge = hb ? Math.round((now.getTime() - hb.at.getTime()) / 1000) : null;
  const workerOk = workerAge !== null && workerAge < 120;
  const failures = board.reduce((n, b) => n + (b.log?.checks ?? []).filter((c) => c.result === "SOURCE_UNAVAILABLE").length, 0);
  const cities = [...new Set(all.map((r) => r.item.cityId))];
  const active = controls.filter((c) => !c.liftedAt);
  const canControl = user.role === "SUPER_ADMIN" || user.role === "CITY_MANAGER";
  const label = (c: (typeof controls)[number]) => c.scope === "GLOBAL" ? "Everything, every city" : c.scope === "CITY" ? `All of ${cityName(c.cityId!)}` : `${categoryName(c.categoryCode!)}${c.cityId ? ` in ${cityName(c.cityId)}` : ", every city"}`;

  return (
    <>
      <PageHead title="City intelligence overview"
        actions={<>
          <FilterSelect name="city" value={city} label="City" options={[["", "All cities"], ...cities.map((c) => [c, cityName(c)] as [string, string])]} />
          {["RESEARCHER", "SUPER_ADMIN"].includes(user.role) ? <Button asChild variant="default"><Link href="/city-vibe/items/new">+ Create item</Link></Button> : null}
        </>} />
      <ErrorBar>{error}</ErrorBar>
      {active.length > 0 && (
        <div className="notice red" style={{ marginBottom: 16 }}>
          <strong>Content is being withdrawn from the app:</strong> {active.map(label).join(" · ")}. Lift it under Emergency controls below.
        </div>
      )}

      <div className="grid kpis">
        <Kpi label="Live now" value={live.length} icon="monitoring" tone="green" />
        <Kpi label="Scheduled" value={scheduled.length} icon="schedule" />
        <Kpi label="In review" value={inReview.length} icon="review" tone="purple" />
        <Kpi label="Needs attention" value={attention.length + stale.length} icon="alert" tone="orange" />
      </div>

      <Card title="All categories" action={<Button asChild variant="outline" size="sm"><Link href="/city-vibe/items">All city items</Link></Button>}>
        <div className="catgrid compact">
          {CATALOG.map((c) => {
            const rows = scoped.filter((r) => r.item.categoryCode === c.code);
            const n = (f: (r: AlertRow) => boolean) => rows.filter(f).length;
            return (
              <Link key={c.code} href={`/city-vibe/items?cat=${c.code}`} className="catcard">
                <strong>{c.name}</strong>
                <span className="catstats">
                  <b className="g">{n((r) => r.status.group === "live")}</b> live · <b>{n((r) => dims(r.item, r.draft, r.status, now).publication.label === "Scheduled")}</b> scheduled · <b className="p">{n((r) => r.status.group === "verify" || r.status.group === "approve")}</b> in review
                </span>
              </Link>
            );
          })}
        </div>
      </Card>
      <div className="spacer" />

      <div className="grid split">
        <div className="stack">
          <Card title="Operational queue" action={<Button asChild variant="outline" size="sm"><Link href="/city-vibe/items">All items →</Link></Button>}>
            {queue.length === 0 ? <Empty title="Nothing in the queue" /> : (
              <div className="tablewrap overviewcompact"><table>
                <thead><tr><th>Item / category</th><th>City</th><th>Severity</th><th>Publication</th><th>Review due</th></tr></thead>
                <tbody>{queue.map((r) => { const d = dims(r.item, r.draft, r.status, now); return (
                  <tr key={String(r.item._id)}>
                    <td><Link className="tablelink" href={`/city-vibe/items/${r.item._id}`}>{String(r.shown.title ?? "Untitled draft")}</Link><div className="tiny">{r.item.publicId} · {categoryName(r.item.categoryCode)}</div></td>
                    <td>{cityName(r.item.cityId)}</td><td><Tag tone={d.severity.tone}>{d.severity.label}</Tag></td>
                    <td><Tag tone={d.publication.tone}>{d.publication.label}</Tag></td><td>{dueAt(r) ? hmz(dueAt(r)) : "—"}</td>
                  </tr>); })}</tbody>
              </table></div>
            )}
          </Card>

          <Card title="Recent activity" action={<Button asChild variant="outline" size="sm"><Link href="/city-vibe/history">Full history</Link></Button>}>
            {recent.rows.length === 0 ? <Empty title="No activity yet" /> : recent.rows.map((h) => (
              <div className="lineitem" key={h.id}>
                <div><Link href={`/city-vibe/items/${h.itemId}`}><strong>{h.title || h.publicId}</strong></Link><div className="tiny">{ACTION_TEXT[h.action] ?? h.action} · {h.actor}</div></div>
                <span className="tiny">{hm(h.at)}</span>
              </div>
            ))}
          </Card>

          {canControl && (
            <Card title="Emergency controls">
              <form action={withdraw} className="fieldgrid">
                <label>What to withdraw
                  <select name="scope" defaultValue="CITY">{SCOPES.filter(([s]) => user.role === "SUPER_ADMIN" || s === "CITY").map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                </label>
                <label>City
                  <select name="cityId" defaultValue={city || (user.cityIds[0] ?? cities[0] ?? "AMR")}>{[...new Set([...cities, ...user.cityIds, "AMR"])].map((c) => <option key={c} value={c}>{cityName(c)}</option>)}</select>
                </label>
                {user.role === "SUPER_ADMIN" && (
                  <label>Category (for “One category”)
                    <select name="categoryCode" defaultValue="">{[["", "—"] as [string, string], ...CATALOG.map((c) => [c.code, c.name] as [string, string])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  </label>
                )}
                <label className="full">Reason (kept on record)<input name="reason" required minLength={5} placeholder="Why is this being withdrawn?" /></label>
                <div className="full"><Button variant="destructive">Withdraw from app now</Button></div>
              </form>
              {controls.length > 0 && <div className="sep" />}
              {controls.map((c) => (
                <div className="lineitem" key={String(c._id)}>
                  <div>
                    <strong>{label(c)}</strong>
                    <div className="tiny">{c.reason} · {c.createdByName}, {hm(c.createdAt)}{c.liftedAt ? ` · lifted by ${c.liftedByName} (${c.liftReason})` : ""}</div>
                  </div>
                  {c.liftedAt ? <Tag>Lifted</Tag> : (
                    <form action={lift} className="row"><input type="hidden" name="id" value={String(c._id)} /><input name="reason" required minLength={5} placeholder="Reason to lift" /><Button variant="outline" size="sm">Lift</Button></form>
                  )}
                </div>
              ))}
            </Card>
          )}
        </div>

        <div className="stack">
          <Card title="Needs attention">
            {attention.length === 0 ? <p className="sub">Nothing needs attention right now.</p> : attention.map(({ r, tag }) => (
              <div className="lineitem" key={r.item.publicId}>
                <div><Link href={`/city-vibe/items/${r.item._id}`}><strong>{String(r.shown.title ?? "Untitled draft")}</strong></Link><div className="tiny">{r.status.label}{dueAt(r) ? ` · Due ${hm(dueAt(r))}` : ""}</div></div>
                <Tag tone={tag[1] as "red" | "orange"}>{tag[0]}</Tag>
              </div>
            ))}
            <div style={{ marginTop: 14 }}><Button asChild variant="outline" size="sm"><Link href="/city-vibe/review">Open review queue</Link></Button></div>
          </Card>
          <Card title="System health">
            <div className="lineitem"><span>Background worker</span><Tag tone={workerOk ? "green" : "red"}>{workerOk ? "Healthy" : hb ? "Stalled" : "Not running"}</Tag></div>
            <div className="lineitem"><span>Worker lag</span><strong>{workerAge === null ? "—" : `${workerAge} s`}</strong></div>
            <div className="lineitem"><span>Queued jobs</span><strong>{pendingJobs}</strong></div>
            <div className="lineitem"><span>Failed jobs</span><strong style={failedJobs ? { color: "var(--red)" } : undefined}>{failedJobs}</strong></div>
            <div className="lineitem"><span>Source failures today</span><strong>{failures}</strong></div>
            <div className="lineitem"><span>Monitoring completed</span><strong>{board.length ? `${done} / ${board.length}` : "—"}</strong></div>
            <div className="lineitem"><span>Need re-verification</span><strong>{stale.length}</strong></div>
          </Card>
        </div>
      </div>
    </>
  );
}
