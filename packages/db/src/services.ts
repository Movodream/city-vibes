import { ObjectId, type Db, type ClientSession } from "mongodb";
import { getCategories } from "./categories";
import {
  policyIssues, can, nextApprovalState, assertCanApprove, isHighRisk, normalizeWindows, nextBoundary, submitContent,
  TransitionError, coerceDraftDates, type Action, type ApprovalState, type IncidentStatus, type Role, type RevisionContent,
} from "@cv/domain";

import { ConflictError, ForbiddenError, NotFoundError, ValidationFailed, type Actor } from "./errors";
import { getPolicy } from "./policies";
export { ConflictError, ForbiddenError, NotFoundError, ValidationFailed, type Actor };
export interface LiveControl {
  paused: boolean; withdrawn: boolean; incidentStatus: IncidentStatus;
  nextActionAt: Date | null; reviewDueAt: Date | null; verifiedUntil: Date | null;
}
export interface ItemDoc {
  _id: ObjectId; publicId: string; cityName: string; categoryCode: string;
  draftRevisionId: ObjectId; publishedRevisionId: ObjectId | null; lockVersion: number;
  liveControl: LiveControl; createdBy: string; createdAt: Date; updatedAt: Date;
}
export interface RevisionDoc {
  _id: ObjectId; itemId: ObjectId; revisionNo: number; content: Record<string, unknown>;
  approvalState: ApprovalState; verification: { state: "PENDING" | "VERIFIED" | "FAILED" | "STALE"; by?: string; at?: Date; verifiedUntil?: Date };
  frozen: boolean; schemaVersion: number; createdBy: string; createdAt: Date; makerId: string;
}

const items = (db: Db) => db.collection<ItemDoc>("city_vibe_items");
const revs = (db: Db) => db.collection<RevisionDoc>("city_vibe_revisions");

function guard(actor: Actor, action: Action, cityName?: string) {
  if (!can(actor.role, action)) throw new ForbiddenError(`Role ${actor.role} cannot ${action}`);
  if (cityName && actor.role !== "SUPER_ADMIN" && actor.cityNames.length > 0 && !actor.cityNames.includes(cityName))
    throw new ForbiddenError("Not assigned to this city");
}

const oid = (s: string) => {
  if (!ObjectId.isValid(s)) throw new NotFoundError("Invalid id");
  return new ObjectId(s);
};

async function audit(db: Db, session: ClientSession | undefined, e: { itemId: ObjectId; revisionId?: ObjectId; actor: string; action: string; reason?: string; at: Date }) {
  await db.collection("audit_logs").insertOne({ ...e, createdAt: e.at }, { session });
}

async function nextPublicId(db: Db): Promise<string> {
  const r = await db.collection<{ _id: string; seq: number }>("counters").findOneAndUpdate(
    { _id: "city_pulse_public_id" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" },
  );
  return `CV-${String(r!.seq).padStart(6, "0")}`;
}

/** Earliest of: next window boundary, review due, freshness expiry, incident start. */
export function computeNextActionAt(c: RevisionContent, verifiedUntil: Date | null, now: Date): Date | null {
  const cands: Date[] = [];
  const wb = nextBoundary(c.windows, now); if (wb) cands.push(wb);
  for (const d of [c.reviewDueAt, verifiedUntil, c.incidentStart, c.expectedEnd]) if (d && d > now) cands.push(d);
  return cands.length ? new Date(Math.min(...cands.map((d) => d.getTime()))) : null;
}

export function deriveIncidentStatus(c: RevisionContent, current: IncidentStatus, now: Date): IncidentStatus {
  if (current === "RESOLVED" || current === "CANCELLED") return current;
  return now < c.incidentStart ? "UPCOMING" : "ONGOING";
}

// ---------- drafts ----------
export async function createDraft(db: Db, actor: Actor, rawContent: Record<string, unknown>, now = new Date()) {
  const content = coerceDraftDates(rawContent);
  const cityName = String(content.cityName ?? "");
  guard(actor, "create", cityName);
  if (!cityName) throw new ValidationFailed({ cityName: ["Required"] });
  const categoryCode = String(content.categoryCode ?? "");
  if (!(await getCategories(db)).some((c) => c.code === categoryCode && c.active)) throw new ValidationFailed({ categoryCode: ["Choose a category that is turned on in Settings"] });
  const itemId = new ObjectId(), revisionId = new ObjectId();
  const publicId = await nextPublicId(db);
  await revs(db).insertOne({
    _id: revisionId, itemId, revisionNo: 1, content, approvalState: "DRAFT", verification: { state: "PENDING" },
    frozen: false, schemaVersion: 1, createdBy: actor.id, makerId: actor.id, createdAt: now,
  });
  await items(db).insertOne({
    _id: itemId, publicId, cityName, categoryCode, draftRevisionId: revisionId, publishedRevisionId: null, lockVersion: 0,
    liveControl: { paused: false, withdrawn: false, incidentStatus: "UNKNOWN", nextActionAt: null, reviewDueAt: null, verifiedUntil: null },
    createdBy: actor.id, createdAt: now, updatedAt: now,
  });
  await audit(db, undefined, { itemId, revisionId, actor: actor.id, action: "create", at: now });
  return { id: itemId.toString(), publicId, lockVersion: 0 };
}

/** Edit the draft. If the current draft revision is frozen (submitted/returned), fork a new revision. */
export async function editDraft(db: Db, actor: Actor, id: string, expectedLock: number, rawContent: Record<string, unknown>, now = new Date()) {
  const content = coerceDraftDates(rawContent);
  const itemId = oid(id);
  const item = await items(db).findOne({ _id: itemId });
  if (!item) throw new NotFoundError("Item not found");
  guard(actor, "edit", item.cityName);
  if (item.lockVersion !== expectedLock) throw new ConflictError("Item changed; refresh");
  const cur = await revs(db).findOne({ _id: item.draftRevisionId });
  if (!cur) throw new NotFoundError("Revision not found");
  if (actor.role === "RESEARCHER" && cur.makerId !== actor.id) throw new ForbiddenError("Not your draft");

  let draftId = cur._id;
  if (cur.frozen) {
    if (cur.approvalState === "REVIEW") throw new TransitionError("Revision is under review");
    draftId = new ObjectId();
    await revs(db).insertOne({
      _id: draftId, itemId, revisionNo: cur.revisionNo + 1, content, approvalState: "DRAFT", verification: { state: "PENDING" },
      frozen: false, schemaVersion: 1, createdBy: actor.id, makerId: actor.id, createdAt: now,
    });
  } else {
    await revs(db).updateOne({ _id: cur._id }, { $set: { content } });
  }
  const r = await items(db).updateOne({ _id: itemId, lockVersion: expectedLock }, { $set: { draftRevisionId: draftId, updatedAt: now }, $inc: { lockVersion: 1 } });
  if (!r.matchedCount) throw new ConflictError("Item changed; refresh");
  await audit(db, undefined, { itemId, revisionId: draftId, actor: actor.id, action: "edit", at: now });
  return { lockVersion: expectedLock + 1 };
}

export async function submit(db: Db, actor: Actor, id: string, expectedLock: number, now = new Date()) {
  const itemId = oid(id);
  const item = await items(db).findOne({ _id: itemId });
  if (!item) throw new NotFoundError("Item not found");
  guard(actor, "submit", item.cityName);
  if (item.lockVersion !== expectedLock) throw new ConflictError("Item changed; refresh");
  const rev = await revs(db).findOne({ _id: item.draftRevisionId });
  if (!rev) throw new NotFoundError("Revision not found");
  const to = nextApprovalState(rev.approvalState, "submit");
  const parsed = submitContent.safeParse(rev.content);
  if (!parsed.success) {
    const fe: Record<string, string[]> = {};
    for (const i of parsed.error.issues) (fe[i.path.join(".") || "_"] ??= []).push(i.message);
    throw new ValidationFailed(fe);
  }
  let windows;
  try { windows = normalizeWindows(parsed.data.windows); } catch (e) { throw new ValidationFailed({ windows: [(e as Error).message] }); }
  const content = { ...parsed.data, windows };
  const issues = policyIssues(content, await getPolicy(db, content.categoryCode));
  if (Object.keys(issues).length) throw new ValidationFailed(issues);
  const r = await items(db).updateOne({ _id: itemId, lockVersion: expectedLock }, { $set: { updatedAt: now }, $inc: { lockVersion: 1 } });
  if (!r.matchedCount) throw new ConflictError("Item changed; refresh");
  await revs(db).updateOne({ _id: rev._id }, { $set: { content, approvalState: to, frozen: true, verification: { state: "PENDING" } } });
  await audit(db, undefined, { itemId, revisionId: rev._id, actor: actor.id, action: "submit", at: now });
  return { lockVersion: expectedLock + 1 };
}

// ---------- verification & decisions ----------
export async function verify(db: Db, actor: Actor, id: string, input: { ok: boolean; verifiedUntil?: Date; note?: string }, now = new Date()) {
  const itemId = oid(id);
  const item = await items(db).findOne({ _id: itemId });
  if (!item) throw new NotFoundError("Item not found");
  guard(actor, "verify", item.cityName);
  const rev = await revs(db).findOne({ _id: item.draftRevisionId });
  if (!rev || rev.approvalState !== "REVIEW") throw new TransitionError("Nothing to verify");
  if (input.ok) {
    if (!input.verifiedUntil || input.verifiedUntil <= now) throw new ValidationFailed({ verifiedUntil: ["Must be in the future"] });
    await revs(db).updateOne({ _id: rev._id }, { $set: { verification: { state: "VERIFIED", by: actor.id, at: now, verifiedUntil: input.verifiedUntil } } });
  } else {
    await revs(db).updateOne({ _id: rev._id }, { $set: { verification: { state: "FAILED", by: actor.id, at: now } } });
  }
  await db.collection("verification_logs").insertOne({ itemId, revisionId: rev._id, actor: actor.id, ok: input.ok, note: input.note, createdAt: now });
  await audit(db, undefined, { itemId, revisionId: rev._id, actor: actor.id, action: input.ok ? "verify" : "verify_failed", reason: input.note, at: now });
}

export async function returnOrReject(db: Db, actor: Actor, id: string, kind: "return" | "reject", reason: string, now = new Date()) {
  if (!reason.trim()) throw new ValidationFailed({ reason: ["Required"] });
  const itemId = oid(id);
  const item = await items(db).findOne({ _id: itemId });
  if (!item) throw new NotFoundError("Item not found");
  guard(actor, kind, item.cityName);
  const rev = await revs(db).findOne({ _id: item.draftRevisionId });
  if (!rev) throw new NotFoundError("Revision not found");
  const to = nextApprovalState(rev.approvalState, kind);
  await revs(db).updateOne({ _id: rev._id }, { $set: { approvalState: to } });
  await audit(db, undefined, { itemId, revisionId: rev._id, actor: actor.id, action: kind, reason, at: now });
}

/** Atomic: pointer + liveControl + approval log + audit + outbox commit together or not at all. */
export async function approve(db: Db, actor: Actor, id: string, expectedLock: number, revisionId: string, now = new Date()) {
  const itemId = oid(id), revId = oid(revisionId);
  const session = db.client.startSession();
  try {
    await session.withTransaction(async () => {
      const item = await items(db).findOne({ _id: itemId }, { session });
      if (!item) throw new NotFoundError("Item not found");
      guard(actor, "approve", item.cityName);
      if (item.lockVersion !== expectedLock) throw new ConflictError("Item changed; refresh");
      const rev = await revs(db).findOne({ _id: revId, itemId }, { session });
      if (!rev) throw new NotFoundError("Revision not found");
      if (!item.draftRevisionId.equals(rev._id)) throw new TransitionError("Not the current proposed revision");
      nextApprovalState(rev.approvalState, "approve");
      const content = rev.content as unknown as RevisionContent;
      const highRisk = isHighRisk(content, await getPolicy(db, content.categoryCode));
      assertCanApprove({ actorId: actor.id, makerId: rev.makerId, highRisk, verified: rev.verification.state === "VERIFIED" });
      const verifiedUntil = rev.verification.verifiedUntil ?? null;
      if (!verifiedUntil || verifiedUntil <= now) throw new TransitionError("Verification has expired");
      const control: LiveControl = {
        paused: false, withdrawn: false, incidentStatus: deriveIncidentStatus(content, "UNKNOWN", now),
        nextActionAt: computeNextActionAt(content, verifiedUntil, now), reviewDueAt: content.reviewDueAt, verifiedUntil,
      };
      const r = await items(db).updateOne({ _id: itemId, lockVersion: expectedLock },
        { $set: { publishedRevisionId: rev._id, liveControl: control, updatedAt: now }, $inc: { lockVersion: 1 } }, { session });
      if (!r.matchedCount) throw new ConflictError("Item changed; refresh");
      await revs(db).updateOne({ _id: rev._id }, { $set: { approvalState: "APPROVED" } }, { session });
      await db.collection("approval_logs").insertOne({ itemId, revisionId: rev._id, actor: actor.id, createdAt: now }, { session });
      await audit(db, session, { itemId, revisionId: rev._id, actor: actor.id, action: "approve", at: now });
      await db.collection("outbox_events").insertOne({
        eventKey: `published:${itemId}:${rev._id}`, type: "PUBLISHED", itemId, revisionId: rev._id,
        state: "pending", dueAt: now, attempts: 0, leaseUntil: null, createdAt: now,
      }, { session });
    });
  } finally { await session.endSession(); }
}

// ---------- live control ----------
async function liveAction(db: Db, actor: Actor, id: string, expectedLock: number, action: "pause" | "resume" | "resolve" | "withdraw", reason: string, now: Date) {
  if (!reason.trim()) throw new ValidationFailed({ reason: ["Required"] });
  const itemId = oid(id);
  const item = await items(db).findOne({ _id: itemId });
  if (!item) throw new NotFoundError("Item not found");
  guard(actor, action, item.cityName);
  if (item.lockVersion !== expectedLock) throw new ConflictError("Item changed; refresh");
  if (!item.publishedRevisionId) throw new TransitionError("Item is not published");
  const lc = item.liveControl;
  const set: Record<string, unknown> = { updatedAt: now };
  if (action === "pause") { if (lc.paused) throw new TransitionError("Already paused"); set["liveControl.paused"] = true; }
  if (action === "resume") {
    if (!lc.paused) throw new TransitionError("Not paused");
    if (lc.incidentStatus === "RESOLVED" || lc.incidentStatus === "CANCELLED" || lc.withdrawn) throw new TransitionError("Cannot resume a resolved/withdrawn item");
    if (!lc.verifiedUntil || lc.verifiedUntil <= now) throw new TransitionError("Verification is stale; re-verify before resuming");
    set["liveControl.paused"] = false;
  }
  if (action === "resolve") set["liveControl.incidentStatus"] = "RESOLVED";
  if (action === "withdraw") set["liveControl.withdrawn"] = true;
  if (action === "resolve" || action === "withdraw") set["liveControl.nextActionAt"] = null;
  const r = await items(db).updateOne({ _id: itemId, lockVersion: expectedLock }, { $set: set, $inc: { lockVersion: 1 } });
  if (!r.matchedCount) throw new ConflictError("Item changed; refresh");
  await audit(db, undefined, { itemId, revisionId: item.publishedRevisionId, actor: actor.id, action, reason, at: now });
  await db.collection("outbox_events").insertOne({
    eventKey: `${action}:${itemId}:${expectedLock + 1}`, type: action.toUpperCase(), itemId, revisionId: item.publishedRevisionId,
    state: "pending", dueAt: now, attempts: 0, leaseUntil: null, createdAt: now,
  });
  return { lockVersion: expectedLock + 1 };
}
export const pause = (db: Db, a: Actor, id: string, lock: number, reason: string, now = new Date()) => liveAction(db, a, id, lock, "pause", reason, now);
export const resume = (db: Db, a: Actor, id: string, lock: number, reason: string, now = new Date()) => liveAction(db, a, id, lock, "resume", reason, now);
export const resolve = (db: Db, a: Actor, id: string, lock: number, reason: string, now = new Date()) => liveAction(db, a, id, lock, "resolve", reason, now);
export const withdraw = (db: Db, a: Actor, id: string, lock: number, reason: string, now = new Date()) => liveAction(db, a, id, lock, "withdraw", reason, now);

// ---------- reads ----------
export async function getItemDetail(db: Db, actor: Actor, id: string) {
  const item = await items(db).findOne({ _id: oid(id) });
  if (!item) throw new NotFoundError("Item not found");
  if (actor.role !== "SUPER_ADMIN" && actor.cityNames.length > 0 && !actor.cityNames.includes(item.cityName))
    throw new ForbiddenError("Not assigned to this city");
  const revisions = await revs(db).find({ itemId: item._id }).sort({ revisionNo: 1 }).toArray();
  const history = await db.collection("audit_logs").find({ itemId: item._id }).sort({ createdAt: -1 }).limit(100).toArray();
  return { item, revisions, history };
}

export async function listItems(db: Db, opts: { cityName?: string; cursor?: string; limit?: number } = {}) {
  const limit = Math.min(opts.limit ?? 25, 100);
  const q: Record<string, unknown> = {};
  if (opts.cityName) q.cityName = opts.cityName;
  if (opts.cursor) q._id = { $lt: oid(opts.cursor) };
  const rows = await items(db).find(q).sort({ _id: -1 }).limit(limit + 1).toArray();
  const page = rows.slice(0, limit);
  return { data: page, nextCursor: rows.length > limit ? page[page.length - 1]!._id.toString() : null };
}

// ---------- worker primitives (MongoDB leases, no queue) ----------
export async function claimDueItems(db: Db, now: Date, leaseMs: number, limit = 20): Promise<ItemDoc[]> {
  const out: ItemDoc[] = [];
  for (let i = 0; i < limit; i++) {
    const doc = await items(db).findOneAndUpdate(
      { "liveControl.nextActionAt": { $lte: now }, $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: null }, { leaseUntil: { $lte: now } }] },
      { $set: { leaseUntil: new Date(now.getTime() + leaseMs) } } as never, { returnDocument: "after" },
    );
    if (!doc) break;
    out.push(doc);
  }
  return out;
}

/** Recompute control state from canonical data; releases the lease. Idempotent. */
export async function reconcileItem(db: Db, item: ItemDoc, now: Date) {
  const fresh = await items(db).findOne({ _id: item._id });
  if (!fresh || !fresh.publishedRevisionId) {
    await items(db).updateOne({ _id: item._id }, { $unset: { leaseUntil: "" } } as never);
    return;
  }
  const rev = await revs(db).findOne({ _id: fresh.publishedRevisionId });
  if (!rev) return;
  const content = rev.content as unknown as RevisionContent;
  const lc = fresh.liveControl;
  const incidentStatus = deriveIncidentStatus(content, lc.incidentStatus, now);
  const done = lc.incidentStatus === "RESOLVED" || lc.incidentStatus === "CANCELLED" || lc.withdrawn;
  const nextActionAt = done ? null : computeNextActionAt(content, lc.verifiedUntil, now);
  await items(db).updateOne({ _id: fresh._id }, {
    $set: { "liveControl.incidentStatus": incidentStatus, "liveControl.nextActionAt": nextActionAt }, $unset: { leaseUntil: "" },
  } as never);
  // Overdue review / stale verification -> internal reminder, deduped by item+revision+deadline.
  const overdue = (lc.reviewDueAt && lc.reviewDueAt <= now) || (lc.verifiedUntil && lc.verifiedUntil <= now);
  if (overdue && !done) {
    const deadline = (lc.verifiedUntil && lc.verifiedUntil <= now ? lc.verifiedUntil : lc.reviewDueAt)!;
    await db.collection("outbox_events").updateOne(
      { eventKey: `verify-reminder:${fresh._id}:${rev._id}:${deadline.toISOString()}` },
      { $setOnInsert: { type: "VERIFY_REMINDER", itemId: fresh._id, revisionId: rev._id, state: "pending", dueAt: now, attempts: 0, leaseUntil: null, createdAt: now } },
      { upsert: true },
    );
  }
}

export async function claimOutbox(db: Db, now: Date, leaseMs: number, limit = 20) {
  const out = [];
  for (let i = 0; i < limit; i++) {
    const ev = await db.collection("outbox_events").findOneAndUpdate(
      { state: "pending", dueAt: { $lte: now }, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] },
      { $set: { leaseUntil: new Date(now.getTime() + leaseMs) }, $inc: { attempts: 1 } }, { returnDocument: "after" },
    );
    if (!ev) break;
    out.push(ev);
  }
  return out;
}
export async function completeOutbox(db: Db, id: ObjectId, now: Date) {
  await db.collection("outbox_events").updateOne({ _id: id }, { $set: { state: "done", doneAt: now, leaseUntil: null } });
}
export async function failOutbox(db: Db, id: ObjectId, attempts: number, err: string, now: Date, maxAttempts = 8) {
  const backoff = Math.min(2 ** attempts * 1000, 15 * 60_000) * (0.75 + Math.random() * 0.5);
  await db.collection("outbox_events").updateOne({ _id: id }, {
    $set: attempts >= maxAttempts ? { state: "failed", error: err, leaseUntil: null } : { dueAt: new Date(now.getTime() + backoff), error: err, leaseUntil: null },
  });
}
