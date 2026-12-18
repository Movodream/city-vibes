import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ObjectId } from "mongodb";
import { can, isHighRisk, categoryName, type Action, type RevisionContent } from "@cv/domain";
import { getDb, getPolicy } from "@cv/db";
import { requireUser } from "@/lib/session";
import { loadItemOrNotFound } from "@/lib/alerts";
import { statusOf, dims } from "@/lib/status";
import { ACTION_TEXT } from "@/lib/history";
import { cityName, hm, hmz, upper } from "@/lib/format";
import { Card, Empty, ErrorBar, Field, PageHead, Row, Tag } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { detailText, subtypeCode } from "@/lib/item-fields";
import { loadCategories } from "@/lib/categories";
import { Direct } from "@/components/reason";
import { WithReason } from "@/components/reason-popover";
import { PulseCard, pulseFrom } from "@/components/pulse";
import { Pop } from "@/components/pop";
import { deleteDraft } from "../actions";

export default async function ItemDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const { item, revisions, history } = await loadItemOrNotFound(db, user, id);
  const draft = revisions.find((r) => r._id.equals(item.draftRevisionId))!;
  const published = item.publishedRevisionId ? revisions.find((r) => r._id.equals(item.publishedRevisionId!)) : undefined;
  const now = new Date();
  const status = statusOf(item, draft, published, now);
  const d = dims(item, draft, status, now);
  const c = (published ?? draft).content as unknown as RevisionContent;
  const details = ((c as unknown as { details?: Record<string, unknown> }).details ?? {});
  const categories = await loadCategories(db);
  const fields = categories.find((x) => x.code === item.categoryCode)?.fields ?? [];
  const subtypeName = categories.find((x) => x.code === item.categoryCode)?.subtypes.find((n) => subtypeCode(n) === c.subtypeCode);
  const proposed = draft.content as unknown as RevisionContent;
  const hasPending = Boolean(published && !draft._id.equals(published._id));
  const lc = item.liveControl, lock = item.lockVersion;
  const allow = (a: Action) => can(user.role, a);
  const wins = (Array.isArray(c.windows) ? c.windows : []).map((w) => ({ start: new Date(w.start), end: new Date(w.end) }));

  const actorIds = [...new Set(history.map((h) => String(h.actor)))].filter((x) => ObjectId.isValid(x));
  const names = new Map((await db.collection("users").find({ _id: { $in: actorIds.map((x) => new ObjectId(x)) } }).toArray()).map((u) => [String(u._id), String(u.name)]));

  const highRisk = isHighRisk(c, await getPolicy(db, c.categoryCode)), isMaker = draft.makerId === user.id;
  const canEdit = ["RESEARCHER", "SUPER_ADMIN"].includes(user.role) && draft.approvalState !== "REVIEW" && !(published && draft.approvalState === "APPROVED");
  const live = published && !lc.withdrawn && lc.incidentStatus !== "RESOLVED" && lc.incidentStatus !== "CANCELLED";

  // The four-step journey every city vibe follows, so a newcomer always knows where this one is.
  const step = published ? 3 : draft.approvalState === "REVIEW" ? (draft.verification.state === "VERIFIED" ? 2 : 1) : 0;
  const guidance = draft.approvalState === "REJECTED" ? "This city vibe was rejected and will not be shown."
    : published ? (live ? "Approved and showing to customers." : "Approved. It shows to customers during its display windows.")
    : draft.approvalState === "REVIEW" ? (draft.verification.state === "VERIFIED" ? "It is confirmed as accurate. Now it can be approved." : "A verifier must confirm it is accurate first.")
    : draft.approvalState === "RETURNED" ? "Sent back for changes. Update it and submit again." : "Still a draft. Submit it when the details and source are complete.";

  // What this person should do next, in plain words, based on their role and where the city vibe is.
  const verified = draft.verification.state === "VERIFIED";
  const pendingNote = hasPending && draft.approvalState === "REVIEW" ? " Customers still see the earlier version until this is approved." : "";
  const next: string | null =
    draft.approvalState === "REJECTED" ? null
    : ["DRAFT", "RETURNED"].includes(draft.approvalState) ? (allow("submit") ? (draft.approvalState === "RETURNED" ? "Fix what was asked, then submit it again." : "Finish the details, then submit it for verification.") : "Waiting for a researcher to finish and submit it.")
    : draft.approvalState === "REVIEW" && !verified ? (allow("verify") ? "Check the details. Choose \"It is accurate\" and how long it stays valid, or send it back." : "Waiting for a verifier to check it.") + pendingNote
    : draft.approvalState === "REVIEW" ? (allow("approve") ? (highRisk && isMaker ? "This is high-risk, so a different person has to approve it." : "Approve it to schedule it for customers, or send it back.") : "Waiting for an approver to give the final sign-off.") + pendingNote
    : live ? (allow("pause") || allow("withdraw") ? "It is live. Pause it or use Emergency stop if it is no longer correct." : "It is live. Nothing to do unless it changes.")
    : published ? "Approved. It will show during its display windows." : null;
  const flow: React.ReactNode[] = [];
  if (allow("submit") && ["DRAFT", "RETURNED"].includes(draft.approvalState)) flow.push(<Direct key="s" id={id} lock={lock} action="submit" label="Submit for verification" primary />);
  if (draft.approvalState === "REVIEW" && allow("verify") && draft.verification.state !== "VERIFIED") {
    flow.push(<Direct key="v" id={id} lock={lock} action="verify" label="It is accurate" primary>
      <Field label="Valid for (hours)" hint="After this time the city vibe hides until someone checks it again."><Input name="hours" type="number" min={1} defaultValue={6} /></Field></Direct>);
    flow.push(<WithReason key="vf" id={id} lock={lock} action="verify_fail" label="It is not accurate" confirm="Mark as not accurate" />);
  }
  if (draft.approvalState === "REVIEW" && allow("approve")) {
    const blocked = highRisk && isMaker;
    const unverified = draft.verification.state !== "VERIFIED";
    flow.push(<div key="a" className="grid gap-1.5">
      <Direct id={id} lock={lock} action="approve" label="Approve and schedule" revisionId={String(draft._id)} primary disabled={blocked || unverified} />
      {blocked ? <p className="text-xs text-amber-700">This is a high-risk city vibe, so a different person has to approve it.</p>
        : unverified ? <p className="text-xs text-muted-foreground">Available after a verifier confirms it is accurate.</p> : null}
    </div>);
  }
  if (draft.approvalState === "REVIEW" && allow("return")) flow.push(<WithReason key="r" id={id} lock={lock} action="return" label="Send back for changes" confirm="Send back" />);
  if (draft.approvalState === "REVIEW" && allow("reject")) flow.push(<WithReason key="j" id={id} lock={lock} action="reject" label="Reject" confirm="Reject city vibe" danger />);

  const diff = (a?: string, b?: string) => (a !== b ? <mark className="rounded bg-amber-100 px-1">{b || "—"}</mark> : (b || "—"));
  const STEPS = ["Draft", "Verify", "Approve", "Live"];

  return (
    <>
      <PageHead title={String(c.title ?? "Untitled draft")} description={`${cityName(item.cityName)} · ${categoryName(item.categoryCode)} · version ${(published ?? draft).revisionNo}`}
        actions={<>
          {canEdit && <Button asChild variant="outline"><Link href={`/city-vibe/items/${id}/edit`}>Edit</Link></Button>}
          {canEdit && !published && draft.approvalState === "DRAFT" && (
            <Pop label="Delete" danger>
              <form action={deleteDraft} className="grid gap-3"><input type="hidden" name="id" value={id} />
                <p className="text-sm"><strong>Delete this draft?</strong> It was never sent for review, so it is removed completely. This can’t be undone.</p>
                <Button variant="destructive">Yes, delete it</Button></form>
            </Pop>)}
          {live && !lc.paused && allow("pause") && <WithReason id={id} lock={lock} action="pause" label="Pause" confirm="Pause now" danger />}
          {live && lc.paused && allow("resume") && <WithReason id={id} lock={lock} action="resume" label="Resume" confirm="Resume now" />}
          {live && allow("resolve") && <WithReason id={id} lock={lock} action="resolve" label="Mark resolved" confirm="Mark resolved" danger />}
          {live && allow("withdraw") && <WithReason id={id} lock={lock} action="withdraw" label="Withdraw" confirm="Withdraw now" danger />}
        </>} />
      <ErrorBar>{error}</ErrorBar>

      <Card className="mb-4">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-2" aria-label="Progress">
          {STEPS.map((l, n) => (
            <li key={l} className="flex items-center gap-2" aria-current={n === step ? "step" : undefined}>
              <span className={cn("grid size-6 place-items-center rounded-full text-xs font-bold", n < step ? "bg-success text-white" : n === step ? "bg-brand-gradient text-white" : "bg-slate-100 text-slate-500")}>{n < step ? "✓" : n + 1}</span>
              <span className={cn("text-sm font-semibold", n > step && "text-muted-foreground")}>{l}</span>
              {n < STEPS.length - 1 && <span className="mx-1 hidden h-px w-8 bg-border sm:block" />}
            </li>
          ))}
        </ol>
        <p className="mt-2 text-sm text-muted-foreground">{guidance}</p>
        {next && <p className="mt-1.5 text-sm"><strong className="font-semibold">Your next step: </strong>{next}</p>}
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)]">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
          <Card title="What customers will read">
            <div className="mb-2 flex flex-wrap items-center gap-2"><Tag tone={d.severity.tone}>{d.severity.label}</Tag><Tag tone="blue">{String(c.priority ?? "—")}</Tag><span className="text-xs text-muted-foreground">{categoryName(item.categoryCode)}{subtypeName ? ` · ${subtypeName}` : ""} · {c.linkedLocationIds?.length ? c.linkedLocationIds.join(", ") : upper(c.scope)}</span></div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 text-sm">
              {c.flashText && <div><strong className="block text-xs text-muted-foreground">Short description</strong><p>{c.flashText}</p></div>}
              {c.description && <div><strong className="block text-xs text-muted-foreground">Full description</strong><p>{c.description}</p></div>}
            </div>
          </Card>

          {fields.length > 0 && (
            <Card title={`${categoryName(item.categoryCode)} details`}>
              {fields.map((f) => <Row key={f.key} label={f.label}>{detailText(details[f.key])}</Row>)}
            </Card>
          )}

          {hasPending && (
            <Card title="Changes waiting for approval" description="Customers still see the published version until this is approved.">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border p-3 text-sm"><div className="text-xs font-semibold text-muted-foreground">Published (version {(published ?? draft).revisionNo})</div><p className="mt-1">{c.flashText}</p></div>
                <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 text-sm"><div className="text-xs font-semibold text-muted-foreground">Proposed (version {draft.revisionNo})</div>
                  <p className="mt-1">{diff(c.title, proposed.title)}</p><p className="mt-1">{diff(c.flashText, proposed.flashText)}</p></div>
              </div>
            </Card>
          )}

          <Card title="History" flush>
            {history.length === 0 ? <Empty title="No activity yet" /> : (
              <Table>
                <TableHeader><TableRow><TableHead>Time (IST)</TableHead><TableHead>What happened</TableHead><TableHead>Who</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
                <TableBody>{history.map((h) => (
                  <TableRow key={String(h._id)}>
                    <TableCell>{hm(h.createdAt)}</TableCell><TableCell>{ACTION_TEXT[String(h.action)] ?? String(h.action)}</TableCell>
                    <TableCell>{names.get(String(h.actor)) ?? "System"}</TableCell><TableCell className="whitespace-normal">{h.reason ? `“${String(h.reason)}”` : "—"}</TableCell>
                  </TableRow>))}</TableBody>
              </Table>
            )}
          </Card>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
          {flow.length > 0 && <Card title="What to do next"><div className="grid gap-2.5">{flow}</div></Card>}
          <Card title="Checks">
            <Row label="Checked until">{hmz(published ? lc.verifiedUntil : draft.verification.verifiedUntil)}</Row>
            <Row label="Re-check by">{hmz(c.reviewDueAt)}</Row>
          </Card>
          <Card title="When it shows">
            <Row label="Incident">{c.incidentStart ? `${hm(c.incidentStart)}–${c.expectedEnd ? hm(c.expectedEnd) : "open"} IST` : "—"}</Row>
            {wins.map((w, n) => <Row key={n} label={`Display window ${n + 1}`}>{hm(w.start)}–{hm(w.end)}</Row>)}
          </Card>
          <Card title="Customer preview"><PulseCard d={pulseFrom(c as unknown as Record<string, unknown>, now)} /></Card>
        </div>
      </div>
    </>
  );
}
