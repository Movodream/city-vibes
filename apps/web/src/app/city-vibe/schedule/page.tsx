import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getDb } from "@cv/db";
import { categoryName } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadAlertRows } from "@/lib/alerts";
import { dims } from "@/lib/status";
import { TZ, hm, hmz } from "@/lib/format";
import { Card, Empty, PageHead, Tabs, Tag } from "@/components/kit";
import { WithReason } from "@/components/reason-popover";
import { can } from "@cv/domain";

const TABS = ["All", "Live", "Scheduled", "Paused", "Ended"];
const hourOf = (d: Date) => Number(hm(d).slice(0, 2)) + Number(hm(d).slice(3)) / 60;

export default async function Schedule({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab ?? "") ? sp.tab! : "All";
  const user = await requireUser();
  const now = new Date();
  const all = (await loadAlertRows(await getDb(), user, now, 200)).filter((r) => r.published);
  const keyOf = (k: string, g: string) => (g === "live" ? "Live" : k === "paused" ? "Paused" : g === "scheduled" ? "Scheduled" : g === "other" ? "Ended" : "Live");
  const rows = all.filter((r) => tab === "All" || keyOf(r.status.key, r.status.group) === tab);

  const shown = rows.slice(0, 4);
  const wins = shown.flatMap((r) => (r.shown.windows ?? []).map((w) => ({ r, s: new Date(w.start), e: new Date(w.end) })));
  const lo = wins.length ? Math.max(0, Math.floor(Math.min(...wins.map((w) => hourOf(w.s))))) : 6;
  const hi = wins.length ? Math.min(24, Math.ceil(Math.max(...wins.map((w) => hourOf(w.e) || 24)))) : 22;
  const span = Math.max(1, hi - lo);
  const pos = (h: number) => `${Math.min(100, Math.max(0, ((h - lo) / span) * 100))}%`;
  const step = Math.max(1, Math.ceil(span / 8));
  const ticks = Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => lo + i * step);
  const nowH = hourOf(now);
  const canAct = can(user.role, "pause");

  return (
    <>
      <PageHead title="Live & schedule"
        actions={["RESEARCHER", "SUPER_ADMIN"].includes(user.role) ? <Button asChild variant="default"><Link href="/city-vibe/items/new">Create item</Link></Button> : undefined} />
      <Card title={`Today · ${new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(now)} · IST`}>
        <Tabs base="/city-vibe/schedule" tabs={TABS} current={tab} />
        <div className="spacer" />
        {rows.length === 0 ? <Empty title="Nothing scheduled here">Approved alerts and their display windows appear on this page.</Empty> : (
          <>
            <h3>Display timeline</h3>
            <div className="tlaxis"><div /><div>{ticks.map((t) => <span key={t} style={{ left: pos(t) }}>{String(t % 24).padStart(2, "0")}:00</span>)}</div></div>
            <div className="timegrid">
              {shown.flatMap((r) => {
                const lc = r.item.liveControl;
                const w = (r.shown.windows ?? []).map((x) => ({ s: new Date(x.start), e: new Date(x.end) }));
                const fresh = lc.verifiedUntil;
                const out = w.map((x, i) => {
                  const needs = fresh && x.s >= fresh;
                  return (
                    <div className="tl" key={`${r.item.publicId}-${i}`}>
                      <span>{r.item.publicId} · Window {i + 1}</span>
                      <div className="tlbar">
                        <span style={{ left: pos(hourOf(x.s)), width: `calc(${pos(hourOf(x.e) || 24)} - ${pos(hourOf(x.s))})`, background: needs ? "#ddd5fb" : "#bfe0fb", color: needs ? "#5b3fc0" : "#0d72b9", fontWeight: 700 }}>
                          {hm(x.s).slice(0, 2)}–{hm(x.e).slice(0, 2)}{needs ? " · requires fresh verification" : ""}
                        </span>
                        {nowH >= lo && nowH <= hi && <i className="nowline" style={{ left: pos(nowH) }} />}
                      </div>
                    </div>
                  );
                });
                const c = r.shown;
                if (c.incidentStart) out.push(
                  <div className="tl" key={`${r.item.publicId}-inc`}><span>{r.item.publicId} · Incident duration</span>
                    <div className="tlbar"><span style={{ left: pos(hourOf(new Date(c.incidentStart))), width: `calc(${pos(c.expectedEnd ? hourOf(new Date(c.expectedEnd)) || 24 : hi)} - ${pos(hourOf(new Date(c.incidentStart)))})`, background: "#e1e6ef", color: "#4a5568" }}>
                      {hm(c.incidentStart).slice(0, 2)}–{c.expectedEnd ? hm(c.expectedEnd).slice(0, 2) : "open"}</span></div></div>);
                return out;
              })}
            </div>
            <hr className="sep" />
            <div className="tablewrap"><table>
              <thead><tr><th>Item</th><th>Incident</th><th>Publication</th><th>Review due</th><th>Fresh until</th><th>Actions</th></tr></thead>
              <tbody>{rows.map((r) => { const d = dims(r.item, r.draft, r.status, now); const live = !r.item.liveControl.withdrawn && !["RESOLVED", "CANCELLED"].includes(r.item.liveControl.incidentStatus); const back = "/city-vibe/schedule"; return (
                <tr key={String(r.item._id)}>
                  <td><Link className="tablelink" href={`/city-vibe/items/${r.item._id}`}>{String(r.shown.title ?? "")}</Link><div className="tiny">{r.item.publicId} · {categoryName(r.item.categoryCode)}</div></td>
                  <td><Tag tone={d.incident.tone}>{d.incident.label}</Tag></td><td><Tag tone={d.publication.tone}>{d.publication.label}</Tag></td>
                  <td>{r.shown.reviewDueAt ? hm(r.shown.reviewDueAt) : "—"}</td><td>{hmz(r.item.liveControl.verifiedUntil)}</td>
                  <td>{canAct && live ? (
                    <div className="row" style={{ gap: 6, flexWrap: "nowrap", alignItems: "flex-start" }}>
                      {r.item.liveControl.paused ? <WithReason small id={String(r.item._id)} lock={r.item.lockVersion} action="resume" label="Resume" confirm="Resume now" back={back} align="right" />
                        : <WithReason small id={String(r.item._id)} lock={r.item.lockVersion} action="pause" label="Pause" confirm="Pause now" danger back={back} align="right" />}
                      <WithReason small id={String(r.item._id)} lock={r.item.lockVersion} action="resolve" label="Resolve" confirm="Mark resolved" danger back={back} align="right" />
                      <WithReason small id={String(r.item._id)} lock={r.item.lockVersion} action="withdraw" label="Withdraw" confirm="Withdraw now" danger back={back} align="right" />
                    </div>) : <span className="sub">—</span>}</td>
                </tr>); })}</tbody>
            </table></div>
          </>
        )}
      </Card>
    </>
  );
}
