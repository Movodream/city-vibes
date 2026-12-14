import { ObjectId, type Db } from "mongodb";
import { SHIFTS, type ShiftId } from "@cv/domain";
import { ForbiddenError, NotFoundError, ValidationFailed, type Actor } from "./errors";
import { ROLES } from "./users";

const oid = (s: string) => { if (!ObjectId.isValid(s)) throw new NotFoundError("Not found"); return new ObjectId(s); };
const manager = (a: Actor) => ["CITY_MANAGER", "SUPER_ADMIN"].includes(a.role);

// ---------- sources ----------
export async function updateSource(db: Db, actor: Actor, id: string, i: { name: string; issuer: string; url?: string; categoryCode: string; mandatory: boolean; cityNames?: string[] }) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage sources");
  const fe: Record<string, string[]> = {};
  if (!i.name.trim()) fe.name = ["Enter a name"];
  if (!i.issuer.trim()) fe.issuer = ["Enter who issues it"];
  if (i.url && !/^https?:\/\//i.test(i.url)) fe.url = ["The link must start with http or https"];
  if (Object.keys(fe).length) throw new ValidationFailed(fe);
  const r = await db.collection("source_registry").updateOne({ _id: oid(id) }, { $set: { name: i.name.trim(), issuer: i.issuer.trim(), url: i.url?.trim() || undefined, categoryCode: i.categoryCode, mandatory: i.mandatory, ...(i.cityNames?.length ? { cityNames: i.cityNames } : {}) } });
  if (!r.matchedCount) throw new NotFoundError("Source not found");
}

export async function deleteSource(db: Db, actor: Actor, id: string) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage sources");
  const used = await db.collection("monitoring_logs").countDocuments({ "checks.sourceId": id });
  if (used) throw new ValidationFailed({ source: ["Checks have already been logged against this source, so it can’t be deleted. Turn it off instead."] });
  const r = await db.collection("source_registry").deleteOne({ _id: oid(id) });
  if (!r.deletedCount) throw new NotFoundError("Source not found");
}

// ---------- assignments ----------
export async function updateAssignment(db: Db, actor: Actor, id: string, i: { cityName: string; categoryCode: string; shiftId: string }) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can assign work");
  if (!SHIFTS.includes(i.shiftId as ShiftId)) throw new ValidationFailed({ shiftId: ["Choose a shift"] });
  try {
    const r = await db.collection("assignments").updateOne({ _id: oid(id) }, { $set: { cityName: i.cityName, categoryCode: i.categoryCode, shiftId: i.shiftId } });
    if (!r.matchedCount) throw new NotFoundError("Assignment not found");
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new ValidationFailed({ shiftId: ["That person already has this shift and category"] });
    throw e;
  }
}

export async function deleteAssignment(db: Db, actor: Actor, id: string) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can assign work");
  const used = await db.collection("monitoring_logs").countDocuments({ assignmentId: oid(id) });
  if (used) throw new ValidationFailed({ assignment: ["Daily checks were already logged for this assignment, so it can’t be deleted. Use Remove to stop it instead."] });
  const r = await db.collection("assignments").deleteOne({ _id: oid(id) });
  if (!r.deletedCount) throw new NotFoundError("Assignment not found");
}

// ---------- staff ----------
export async function updateStaff(db: Db, actor: Actor, id: string, i: { name: string; role: string }) {
  if (actor.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can manage staff");
  if (!i.name.trim()) throw new ValidationFailed({ name: ["Enter a name"] });
  if (!ROLES.includes(i.role as never)) throw new ValidationFailed({ role: ["Choose a role"] });
  if (id === actor.id && i.role !== actor.role) throw new ValidationFailed({ role: ["You can’t change your own role"] });
  const r = await db.collection("users").updateOne({ _id: oid(id), system: { $ne: true } }, { $set: { name: i.name.trim(), role: i.role, cityNames: [] } });
  if (!r.matchedCount) throw new NotFoundError("User not found");
}

export async function deleteStaff(db: Db, actor: Actor, id: string) {
  if (actor.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can manage staff");
  if (id === actor.id) throw new ValidationFailed({ user: ["You can’t delete your own account"] });
  const [acts, shifts] = await Promise.all([
    db.collection("audit_logs").countDocuments({ actor: id }),
    db.collection("assignments").countDocuments({ staffId: id }),
  ]);
  if (acts || shifts) throw new ValidationFailed({ user: ["This person already has recorded activity, so the account can’t be deleted. Deactivate it instead; the history stays intact."] });
  const r = await db.collection("users").deleteOne({ _id: oid(id), system: { $ne: true } });
  if (!r.deletedCount) throw new NotFoundError("User not found");
}

// ---------- city vibes ----------
/** Only a city vibe that was never sent for review can be deleted. Anything that went further stays on record. */
export async function deleteDraftItem(db: Db, actor: Actor, id: string) {
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(actor.role)) throw new ForbiddenError("Only a researcher can delete a draft");
  const item = await db.collection("city_vibe_items").findOne({ _id: oid(id) });
  if (!item) throw new NotFoundError("City Vibe not found");
  if (actor.role !== "SUPER_ADMIN" && actor.cityNames.length && !actor.cityNames.includes(String(item.cityName))) throw new ForbiddenError("This city vibe is in another city");
  const sent = await db.collection("audit_logs").countDocuments({ itemId: item._id, action: { $nin: ["create", "edit"] } });
  const draft = await db.collection("city_vibe_revisions").findOne({ _id: item.draftRevisionId });
  if (sent || item.publishedRevisionId || draft?.approvalState !== "DRAFT") throw new ValidationFailed({ item: ["This city vibe has already been sent for review, so it can’t be deleted. Use Reject, Withdraw or Mark resolved instead."] });
  await Promise.all([
    db.collection("city_vibe_revisions").deleteMany({ itemId: item._id }),
    db.collection("audit_logs").deleteMany({ itemId: item._id }),
    db.collection("city_vibe_items").deleteOne({ _id: item._id }),
  ]);
}

/** Super admin only: remove a city vibe in any state, live ones included. The city vibe and its revisions are deleted so it leaves the customer app at once;
 *  the earlier audit entries stay, plus one "delete" entry that names the city vibe, so History still explains what happened. */
export async function deleteAlert(db: Db, actor: Actor, id: string, now = new Date()) {
  if (actor.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can delete a city vibe that has been sent for review");
  const item = await db.collection("city_vibe_items").findOne({ _id: oid(id) });
  if (!item) throw new NotFoundError("City Vibe not found");
  const rev = await db.collection("city_vibe_revisions").findOne({ _id: item.publishedRevisionId ?? item.draftRevisionId });
  const title = String((rev?.content as { title?: string } | undefined)?.title ?? "Untitled draft");
  await db.collection("audit_logs").insertOne({ itemId: item._id, actor: actor.id, action: "delete", reason: `${item.publicId} · ${title}`, createdAt: now });
  await Promise.all([
    db.collection("city_vibe_revisions").deleteMany({ itemId: item._id }),
    db.collection("city_vibe_items").deleteOne({ _id: item._id }),
  ]);
}

// ---------- automatic sources (official alert feeds) ----------
/** The reader understands the NDMA SACHET feed format, so only NDMA addresses are accepted. This also stops the server from fetching arbitrary addresses. */
function checkFeedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || !(u.hostname === "ndma.gov.in" || u.hostname.endsWith(".ndma.gov.in"))) return "Use an https:// address on ndma.gov.in (an official NDMA SACHET feed)";
    return null;
  } catch { return "Enter a full address starting with https://"; }
}

async function checkFeedInput(db: Db, i: { name: string; url: string; cityNames: string[]; pollMinutes: number }) {
  const fe: Record<string, string[]> = {};
  if (!i.name.trim()) fe.name = ["Enter a name"];
  const bad = checkFeedUrl(i.url.trim()); if (bad) fe.url = [bad];
  if (!Number.isInteger(i.pollMinutes) || i.pollMinutes < 5 || i.pollMinutes > 1440) fe.pollMinutes = ["Check every 5 to 1440 minutes"];
  const known = new Set((await db.collection("cities").find({}, { projection: { name: 1 } }).toArray()).map((c) => String(c.name)));
  const cityNames = [...new Set(i.cityNames)].filter((c) => known.has(c));
  if (!cityNames.length) fe.cityNames = ["Choose at least one city"];
  if (Object.keys(fe).length) throw new ValidationFailed(fe);
  return cityNames;
}

export async function createFeedSource(db: Db, actor: Actor, i: { name: string; url: string; cityNames: string[]; pollMinutes: number; autoDraft: boolean }, now = new Date()) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage automatic sources");
  const cityNames = await checkFeedInput(db, i);
  const _id = new ObjectId();
  await db.collection("feed_sources").insertOne({
    _id, key: `custom-${_id.toHexString()}`, name: i.name.trim(), kind: "CAP_RSS", url: i.url.trim(), categoryCode: "WEATHER", cityNames, pollMinutes: i.pollMinutes, active: true, autoDraft: i.autoDraft, seen: [],
    lastFetchedAt: null, lastSuccessAt: null, lastSourceUpdatedAt: null, fetchStatus: "NEVER", lastError: null, leaseUntil: null, createdAt: now,
  });
}

export async function updateFeedSource(db: Db, actor: Actor, id: string, i: { name: string; url: string; cityNames: string[]; pollMinutes: number; autoDraft: boolean }) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage automatic sources");
  const cityNames = await checkFeedInput(db, i);
  const r = await db.collection("feed_sources").updateOne({ _id: oid(id) }, { $set: { name: i.name.trim(), url: i.url.trim(), cityNames, pollMinutes: i.pollMinutes, autoDraft: i.autoDraft, fetchStatus: "NEVER", lastError: null, lastFetchedAt: null } });
  if (!r.matchedCount) throw new NotFoundError("Source not found");
}

export async function setFeedSourceActive(db: Db, actor: Actor, id: string, active: boolean) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage automatic sources");
  const r = await db.collection("feed_sources").updateOne({ _id: oid(id) }, { $set: { active } });
  if (!r.matchedCount) throw new NotFoundError("Source not found");
}

export async function deleteFeedSource(db: Db, actor: Actor, id: string) {
  if (!manager(actor)) throw new ForbiddenError("Only a city manager or super admin can manage automatic sources");
  const used = await db.collection("inbox_records").countDocuments({ sourceId: oid(id) });
  if (used) throw new ValidationFailed({ source: [`${used} city vibe${used > 1 ? "s were" : " was"} already collected from this source, so it can’t be deleted. Turn it off instead.`] });
  const r = await db.collection("feed_sources").deleteOne({ _id: oid(id) });
  if (!r.deletedCount) throw new NotFoundError("Source not found");
}
