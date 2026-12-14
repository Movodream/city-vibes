import { ObjectId, type Db } from "mongodb";
import { CHECK_RESULTS, SHIFTS, canComplete, type CheckResult, type ShiftId } from "@cv/domain";
import { ForbiddenError, NotFoundError, ValidationFailed, type Actor } from "./errors";

const MANAGERS = ["CITY_MANAGER", "SUPER_ADMIN"];
const isManager = (a: Actor) => MANAGERS.includes(a.role);
const oid = (s: string) => { if (!ObjectId.isValid(s)) throw new NotFoundError("Not found"); return new ObjectId(s); };

export interface SourceDoc {
  _id: ObjectId; name: string; issuer: string; url?: string; categoryCode: string; cityNames: string[];
  mandatory: boolean; active: boolean; createdAt: Date;
}
export interface AssignmentDoc {
  _id: ObjectId; staffId: string; cityName: string; categoryCode: string; shiftId: ShiftId; active: boolean; createdBy: string; createdAt: Date;
}
export interface CheckDoc { sourceId: string; checkedAt: Date; result: CheckResult; notes?: string }
export interface MonitoringLogDoc {
  _id: ObjectId; assignmentId: ObjectId; staffId: string; cityName: string; categoryCode: string; localDate: string; shiftId: ShiftId;
  checks: CheckDoc[]; linkedItemIds: string[]; status: "OPEN" | "COMPLETED"; completedAt?: Date; exceptionReason?: string; createdAt: Date;
}

const sources = (db: Db) => db.collection<SourceDoc>("source_registry");
const assignments = (db: Db) => db.collection<AssignmentDoc>("assignments");
const logs = (db: Db) => db.collection<MonitoringLogDoc>("monitoring_logs");

export async function ensureMonitoringIndexes(db: Db) {
  await Promise.all([
    assignments(db).createIndex({ staffId: 1, cityName: 1, categoryCode: 1, shiftId: 1 }, { unique: true }),
    sources(db).createIndex({ cityNames: 1, categoryCode: 1, active: 1 }),
    logs(db).createIndex({ cityName: 1, localDate: 1 }),
  ]);
}

// ---------- sources ----------
export async function listSources(db: Db) { return sources(db).find().sort({ categoryCode: 1, name: 1 }).toArray(); }

export async function createSource(db: Db, actor: Actor, i: { name: string; issuer: string; url?: string; categoryCode: string; cityNames: string[]; mandatory: boolean }, now = new Date()) {
  if (!isManager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage sources");
  const fe: Record<string, string[]> = {};
  if (!i.name.trim()) fe.name = ["Enter a name"];
  if (!i.issuer.trim()) fe.issuer = ["Enter who issues it"];
  if (!i.categoryCode) fe.categoryCode = ["Choose a category"];
  if (i.url && !/^https?:\/\//i.test(i.url)) fe.url = ["The link must start with http or https"];
  if (Object.keys(fe).length) throw new ValidationFailed(fe);
  await sources(db).insertOne({ _id: new ObjectId(), name: i.name.trim(), issuer: i.issuer.trim(), url: i.url?.trim() || undefined, categoryCode: i.categoryCode, cityNames: i.cityNames, mandatory: i.mandatory, active: true, createdAt: now });
}
export async function setSourceActive(db: Db, actor: Actor, id: string, active: boolean) {
  if (!isManager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage sources");
  const r = await sources(db).updateOne({ _id: oid(id) }, { $set: { active } });
  if (!r.matchedCount) throw new NotFoundError("Source not found");
}

// ---------- assignments ----------
export async function listAssignments(db: Db, actor: Actor) {
  return assignments(db).find(isManager(actor) || actor.role === "ANALYST" ? {} : { staffId: actor.id }).sort({ cityName: 1, shiftId: 1 }).toArray();
}

export async function createAssignment(db: Db, actor: Actor, i: { staffId: string; cityName: string; categoryCode: string; shiftId: string }, now = new Date()) {
  if (!isManager(actor)) throw new ForbiddenError("Only a city manager or super admin can assign work");
  const fe: Record<string, string[]> = {};
  if (!i.staffId) fe.staffId = ["Choose a person"];
  if (!i.categoryCode) fe.categoryCode = ["Choose a category"];
  if (!SHIFTS.includes(i.shiftId as ShiftId)) fe.shiftId = ["Choose a shift"];
  if (Object.keys(fe).length) throw new ValidationFailed(fe);
  try {
    await assignments(db).insertOne({ _id: new ObjectId(), staffId: i.staffId, cityName: i.cityName, categoryCode: i.categoryCode, shiftId: i.shiftId as ShiftId, active: true, createdBy: actor.id, createdAt: now });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new ValidationFailed({ shiftId: ["That person already has this shift and category"] });
    throw e;
  }
}
export async function setAssignmentActive(db: Db, actor: Actor, id: string, active: boolean) {
  if (!isManager(actor)) throw new ForbiddenError("Only a city manager or super admin can assign work");
  const r = await assignments(db).updateOne({ _id: oid(id) }, { $set: { active } });
  if (!r.matchedCount) throw new NotFoundError("Assignment not found");
}

// ---------- monitoring logs ----------
async function loadOwn(db: Db, actor: Actor, assignmentId: string) {
  const a = await assignments(db).findOne({ _id: oid(assignmentId) });
  if (!a || !a.active) throw new NotFoundError("Assignment not found");
  if (a.staffId !== actor.id && !isManager(actor)) throw new ForbiddenError("This assignment belongs to someone else");
  return a;
}

/** Every check is stored, even when nothing was found. Re-checking the same source adds a new entry. */
export async function recordCheck(db: Db, actor: Actor, assignmentId: string, localDate: string, i: { sourceId: string; result: string; notes?: string }, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) throw new ValidationFailed({ localDate: ["Invalid date"] });
  if (!CHECK_RESULTS.includes(i.result as CheckResult)) throw new ValidationFailed({ result: ["Choose a result"] });
  const a = await loadOwn(db, actor, assignmentId);
  const src = await sources(db).findOne({ _id: oid(i.sourceId) });
  if (!src || !src.active || src.categoryCode !== a.categoryCode || !src.cityNames.includes(a.cityName)) throw new ValidationFailed({ sourceId: ["That source isn’t part of this assignment"] });
  const existing = await logs(db).findOne({ assignmentId: a._id, localDate, shiftId: a.shiftId });
  if (existing?.status === "COMPLETED") throw new ValidationFailed({ localDate: ["This shift log is already complete"] });
  const check: CheckDoc = { sourceId: i.sourceId, checkedAt: now, result: i.result as CheckResult, notes: i.notes?.trim() || undefined };
  await logs(db).updateOne(
    { assignmentId: a._id, localDate, shiftId: a.shiftId },
    { $push: { checks: check }, $setOnInsert: { staffId: a.staffId, cityName: a.cityName, categoryCode: a.categoryCode, linkedItemIds: [], status: "OPEN", createdAt: now } },
    { upsert: true },
  );
}

export async function completeLog(db: Db, actor: Actor, assignmentId: string, localDate: string, exceptionReason?: string, now = new Date()) {
  const a = await loadOwn(db, actor, assignmentId);
  const log = await logs(db).findOne({ assignmentId: a._id, localDate, shiftId: a.shiftId });
  const mandatory = (await sources(db).find({ cityNames: a.cityName, categoryCode: a.categoryCode, active: true, mandatory: true }).toArray()).map((s) => String(s._id));
  const verdict = canComplete(mandatory, log?.checks ?? [], exceptionReason);
  if (!verdict.ok) throw new ValidationFailed({ checks: [`${verdict.missing.length} required source${verdict.missing.length === 1 ? "" : "s"} still to check, or give a reason`] });
  await logs(db).updateOne(
    { assignmentId: a._id, localDate, shiftId: a.shiftId },
    { $set: { status: "COMPLETED", completedAt: now, exceptionReason: exceptionReason?.trim() || undefined }, $setOnInsert: { staffId: a.staffId, cityName: a.cityName, categoryCode: a.categoryCode, checks: [], linkedItemIds: [], createdAt: now } },
    { upsert: true },
  );
}

export interface BoardRow { assignment: AssignmentDoc; sources: SourceDoc[]; log: MonitoringLogDoc | null; checked: number; required: number; done: boolean }

/** Today's work: each active assignment with its sources and how far the log has got. */
export async function getBoard(db: Db, actor: Actor, localDate: string): Promise<BoardRow[]> {
  const as = (await listAssignments(db, actor)).filter((a) => a.active);
  if (!as.length) return [];
  // Two queries total, not two per assignment.
  const [srcs, lgs] = await Promise.all([
    sources(db).find({ active: true, cityNames: { $in: [...new Set(as.map((a) => a.cityName))] }, categoryCode: { $in: [...new Set(as.map((a) => a.categoryCode))] } }).sort({ mandatory: -1, name: 1 }).toArray(),
    logs(db).find({ localDate, assignmentId: { $in: as.map((a) => a._id) } }).toArray(),
  ]);
  const logOf = new Map(lgs.map((l) => [`${l.assignmentId}|${l.shiftId}`, l]));
  return as.map((a) => {
    const mine = srcs.filter((s) => s.categoryCode === a.categoryCode && s.cityNames.includes(a.cityName));
    const log = logOf.get(`${a._id}|${a.shiftId}`) ?? null;
    const required = mine.filter((s) => s.mandatory);
    const seen = new Set((log?.checks ?? []).map((c) => c.sourceId));
    return { assignment: a, sources: mine, log, checked: required.filter((s) => seen.has(String(s._id))).length, required: required.length, done: log?.status === "COMPLETED" };
  });
}
