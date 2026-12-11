import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ObjectId } from "mongodb";
import { can, isHighRisk, categoryName, CATALOG, type Action, type RevisionContent } from "@cv/domain";
import { getDb, getItemDetail, getPolicy } from "@cv/db";
import { requireUser } from "@/lib/session";
import { statusOf, dims } from "@/lib/status";
import { ACTION_TEXT } from "@/lib/history";
import { cityName, hm, hmz, upper } from "@/lib/format";
import { Card, ErrorBar, Tag } from "@/components/kit";
import { DETAIL_FIELDS, detailText, subtypeCode } from "@/lib/item-fields";
import { Direct } from "@/components/reason";
import { WithReason } from "@/components/reason-popover";
import { PulseCard, pulseFrom } from "@/components/pulse";

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div><dt>{k}</dt><dd>{children}</dd></div>;

export default async function ItemDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const { item, revisions, history } = await getItemDetail(db, user, id);
  const draft = revisions.find((r) => r._id.equals(item.draftRevisionId))!;
  const published = item.publishedRevisionId ? revisions.find((r) => r._id.equals(item.publishedRevisionId!)) : undefined;
  const now = new Date();
  const status = statusOf(item, draft, published, now);
  const d = dims(item, draft, status, now);
  const c = (published ?? draft).content as unknown as RevisionContent;
  const details = ((c as unknown as { details?: Record<string, unknown> }).details ?? {});
  const fields = DETAIL_FIELDS[item.categoryCode] ?? [];
  const subtypeName = CATALOG.find((x) => x.code === item.categoryCode)?.subtypes.find((n) => subtypeCode(n) === c.subtypeCode);
  const proposed = draft.content as unknown as RevisionContent;
  const hasPending = Boolean(published && !draft._id.equals(published._id));
  const lc = item.liveControl, lock = item.lockVersion;
  const allow = (a: Action) => can(user.role, a);
  const ev = c.evidence?.[0];
  const wins = (Array.isArray(c.windows) ? c.windows : []).map((w) => ({ start: new Date(w.start), end: new Date(w.end) }));

  const actorIds = [...new Set(history.map((h) => String(h.actor)))].filter((x) => ObjectId.isValid(x));
  const names = new Map((await db.collection("users").find({ _id: { $in: actorIds.map((x) => new ObjectId(x)) } }).toArray()).map((u) => [String(u._id), String(u.name)]));

  const highRisk = isHighRisk(c, await getPolicy(db, c.categoryCode)), isMaker = draft.makerId === user.id;
  const canEdit = ["RESEARCHER", "SUPER_ADMIN"].includes(user.role) && draft.approvalState !== "REVIEW" && !(published && draft.approvalState === "APPROVED");
  const live = published && !lc.withdrawn && lc.incidentStatus !== "RESOLVED" && lc.incidentStatus !== "CANCELLED";

  // Workflow steps for whoever is looking at the page (verify / approve / return / reject).
  const flow: React.ReactNode[] = [];
  if (allow("submit") && ["DRAFT", "RETURNED"].includes(draft.approvalState)) flow.push(<Direct key="s" id={id} lock={lock} action="submit" label="Submit for verification" primary />);
  if (draft.approvalState === "REVIEW" && allow("verify") && draft.verification.state !== "VERIFIED") {
    flow.push(<Direct key="v" id={id} lock={lock} action="verify" label="Verify evidence" primary>
      <label>Confirmed accurate for (hours)<input name="hours" type="number" min={1} defaultValue={6} /></label></Direct>);
    flow.push(<WithReason key="vf" id={id} lock={lock} action="verify_fail" label="Evidence doesn’t check out" confirm="Mark as failed" />);
  }
  if (draft.approvalState === "REVIEW" && allow("approve")) {
    const blocked = highRisk && isMaker;
    flow.push(<div key="a" style={{ display: "grid", gap: 6 }}>
      <Direct id={id} lock={lock} action="approve" label="Approve exact revision" revisionId={String(draft._id)} primary disabled={blocked || draft.verification.state !== "VERIFIED"} />
      {blocked && <p className="tiny" style={{ color: "var(--orange)" }}>High risk: a different person has to approve it.</p>}
    </div>);
  }
  if (draft.approvalState === "REVIEW" && allow("return")) flow.push(<WithReason key="r" id={id} lock={lock} action="return" label="Return for changes" confirm="Return to researcher" />);
  if (draft.approvalState === "REVIEW" && allow("reject")) flow.push(<WithReason key="j" id={id} lock={lock} action="reject" label="Reject" confirm="Reject item" danger />);

  const diff = (a?: string, b?: string) => (a !== b ? <span className="highlight">{b || "—"}</span> : (b || "—"));

  return (
    <>
      <div className="pagehead">
        <div>
          <h1>{String(c.title ?? "Untitled draft")}</h1>
          <p className="muted">{cityName(item.cityId)} · {categoryName(item.categoryCode)} · Revision {(published ?? draft).revisionNo}</p>
        </div>
        <div className="row" style={{ alignItems: "flex-start" }}>
          {canEdit && <Button asChild variant="outline"><Link href={`/city-vibe/items/${id}/edit`}>Edit</Link></Button>}
          {live && !lc.paused && allow("pause") && <WithReason id={id} lock={lock} action="pause" label="Pause" confirm="Pause now" danger align="right" />}
          {live && lc.paused && allow("resume") && <WithReason id={id} lock={lock} action="resume" label="Resume" confirm="Resume now" align="right" />}
          {live && allow("resolve") && <WithReason id={id} lock={lock} action="resolve" label="Resolve" confirm="Mark resolved" danger align="right" />}
          {live && allow("withdraw") && <WithReason id={id} lock={lock} action="withdraw" label="Withdraw" confirm="Withdraw now" danger align="right" />}
        </div>
      </div>
      <ErrorBar>{error}</ErrorBar>

      <div className="statusgrid" style={{ marginBottom: 16 }}>
        {([["Approval", d.approval], ["Verification", d.verification], ["Incident", d.incident], ["Publication", d.publication]] as const).map(([k, x]) => (
          <div className="statusbox" key={k}><div className="tiny">{k}</div><div style={{ marginTop: 6 }}><Tag tone={x.tone}>{x.label}</Tag></div></div>
        ))}
      </div>

      <div className="grid split">
        <div className="stack">
          <Card title="Record content">
            <dl className="dl">
              <Row k="Severity / priority"><Tag tone={d.severity.tone}>{d.severity.label}</Tag> <Tag tone="blue">{String(c.priority ?? "—")}</Tag></Row>
              <Row k="Category">{categoryName(item.categoryCode)}{subtypeName ? ` · ${subtypeName}` : ""}</Row>
              <Row k="Location">{c.linkedLocationIds?.length ? c.linkedLocationIds.join(", ") : upper(c.scope)}</Row>
            </dl>
            <div className="block"><strong>Flash text</strong><p>{c.flashText}</p></div>
            <div className="block"><strong>Description</strong><p>{c.description}</p></div>
            {c.actionText && <div className="block"><strong>Traveller guidance</strong><p>{c.actionText}</p></div>}
          </Card>

          {fields.length > 0 && (
            <Card title={`${categoryName(item.categoryCode)} details`}>
              <dl className="dl">{fields.map((f) => <Row key={f.key} k={f.label}>{detailText(details[f.key])}</Row>)}</dl>
            </Card>
          )}

          <Card title="Revision comparison">
            <div className="grid equal">
              <div className="compare">
                <div className="tiny">{published ? "PUBLISHED REVISION" : "CURRENT DRAFT"}</div>
                <h3 style={{ marginTop: 4 }}>Revision {(published ?? draft).revisionNo}</h3>
                <p>{c.flashText}</p>
              </div>
              <div className="compare new">
                <div className="tiny">PROPOSED REVISION</div>
                {hasPending ? (<>
                  <h3 style={{ marginTop: 4 }}>Revision {draft.revisionNo}</h3>
                  <p>{diff(c.title, proposed.title)}</p><p>{diff(c.flashText, proposed.flashText)}</p>
                  {proposed.actionText !== c.actionText && <p>{diff(c.actionText, proposed.actionText)}</p>}
                </>) : (<><h3 style={{ marginTop: 4 }}>No pending revision</h3><p>Create a revision to propose material changes.</p></>)}
              </div>
            </div>
          </Card>

          <Card title="Audit timeline">
            {history.length === 0 ? <p className="sub">No activity yet.</p> : (
              <div className="tablewrap"><table>
                <thead><tr><th>Time IST</th><th>Action</th><th>Actor</th><th>Details</th></tr></thead>
                <tbody>{history.map((h) => (
                  <tr key={String(h._id)}>
                    <td>{hm(h.createdAt)}</td><td>{ACTION_TEXT[String(h.action)] ?? String(h.action)}</td>
                    <td>{names.get(String(h.actor)) ?? "System"}</td><td style={{ whiteSpace: "normal" }}>{h.reason ? `“${String(h.reason)}”` : `Revision ${(published ?? draft).revisionNo}`}</td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </Card>
        </div>

        <div className="stack">
          {flow.length > 0 && <Card title="Next step"><div style={{ display: "grid", gap: 10 }}>{flow}</div></Card>}
          <Card title="Evidence & freshness">
            <dl className="dl">
              <Row k="Issuer">{ev?.issuer ?? "—"}</Row>
              <Row k="Reference">{ev?.reference ?? (ev?.url ? <a href={ev.url} target="_blank" rel="noopener noreferrer" style={{ color: "#147ec1" }}>Open source ↗</a> : "—")}</Row>
              <Row k="Observed">{hmz(ev?.observedAt)}</Row>
              <Row k="Fresh until">{hmz(published ? lc.verifiedUntil : draft.verification.verifiedUntil)}</Row>
              <Row k="Review due">{hmz(c.reviewDueAt)}</Row>
            </dl>
          </Card>
          <Card title="Display & incident" action={<Button asChild variant="outline" size="sm"><Link href="/city-vibe/schedule">Schedule →</Link></Button>}>
            <dl className="dl">
              <Row k="Incident">{c.incidentStart ? `${hm(c.incidentStart)}–${c.expectedEnd ? hm(c.expectedEnd) : "open"} IST` : "—"}</Row>
              {wins.map((w, i) => <Row key={i} k={`Window ${i + 1}`}>{hm(w.start)}–{hm(w.end)}</Row>)}
            </dl>
          </Card>
          <Card title="Customer card preview"><PulseCard d={pulseFrom(c as unknown as Record<string, unknown>, now)} /></Card>
        </div>
      </div>
    </>
  );
}
