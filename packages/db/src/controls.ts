import { ObjectId, type Db } from "mongodb";
import { ForbiddenError, NotFoundError, ValidationFailed, type Actor } from "./errors";

/**
 * Emergency withdrawal switches. While one is active, matching items are hidden from the public feed
 * regardless of their own state. The control record itself is the audit trail (who, why, when, lifted by whom).
 */
export type ControlScope = "GLOBAL" | "CITY" | "CATEGORY";

export interface ControlDoc {
  _id: ObjectId; scope: ControlScope; cityId?: string; categoryCode?: string;
  reason: string; createdBy: string; createdByName: string; createdAt: Date;
  liftedAt: Date | null; liftedBy?: string; liftedByName?: string; liftReason?: string;
}

const controls = (db: Db) => db.collection<ControlDoc>("emergency_controls");

export const listControls = async (db: Db, limit = 30) => controls(db).find().sort({ createdAt: -1 }).limit(limit).toArray();
export const activeControls = (db: Db) => controls(db).find({ liftedAt: null }).toArray();

/** True when any active control covers this city/category. */
export function isWithdrawn(active: Pick<ControlDoc, "scope" | "cityId" | "categoryCode">[], cityId: string, categoryCode: string) {
  return active.some((c) => c.scope === "GLOBAL" || (c.scope === "CITY" && c.cityId === cityId) || (c.scope === "CATEGORY" && c.categoryCode === categoryCode && (!c.cityId || c.cityId === cityId)));
}

function canControl(actor: Actor, cityId?: string) {
  if (actor.role === "SUPER_ADMIN") return true;
  // A city manager may act only inside their own cities, never globally.
  return actor.role === "CITY_MANAGER" && Boolean(cityId) && (actor.cityIds.length === 0 || actor.cityIds.includes(cityId!));
}

export async function createControl(db: Db, actor: Actor & { name?: string }, i: { scope: ControlScope; cityId?: string; categoryCode?: string; reason: string }, now = new Date()) {
  const errors: Record<string, string[]> = {};
  const reason = i.reason.trim();
  if (reason.length < 5) errors.reason = ["Give a reason of at least 5 characters"];
  if (i.scope === "CITY" && !i.cityId) errors.cityId = ["Choose a city"];
  if (i.scope === "CATEGORY" && !i.categoryCode) errors.categoryCode = ["Choose a category"];
  if (Object.keys(errors).length) throw new ValidationFailed(errors);
  if (!canControl(actor, i.scope === "GLOBAL" ? undefined : i.cityId)) throw new ForbiddenError("You can’t use this emergency control");
  if (actor.role === "CITY_MANAGER" && i.scope !== "CITY") throw new ForbiddenError("City managers can withdraw a whole city only");
  const dup = await controls(db).findOne({ liftedAt: null, scope: i.scope, cityId: i.cityId ?? undefined, categoryCode: i.categoryCode ?? undefined });
  if (dup) throw new ValidationFailed({ scope: ["This control is already active"] });
  await controls(db).insertOne({
    _id: new ObjectId(), scope: i.scope, ...(i.cityId ? { cityId: i.cityId } : {}), ...(i.categoryCode ? { categoryCode: i.categoryCode } : {}),
    reason, createdBy: actor.id, createdByName: actor.name ?? actor.id, createdAt: now, liftedAt: null,
  });
}

export async function liftControl(db: Db, actor: Actor & { name?: string }, id: string, reason: string, now = new Date()) {
  if (!ObjectId.isValid(id)) throw new NotFoundError("Control not found");
  const c = await controls(db).findOne({ _id: new ObjectId(id), liftedAt: null });
  if (!c) throw new NotFoundError("Control not found or already lifted");
  if (!canControl(actor, c.scope === "GLOBAL" ? undefined : c.cityId)) throw new ForbiddenError("You can’t lift this emergency control");
  if (reason.trim().length < 5) throw new ValidationFailed({ reason: ["Give a reason of at least 5 characters"] });
  await controls(db).updateOne({ _id: c._id }, { $set: { liftedAt: now, liftedBy: actor.id, liftedByName: actor.name ?? actor.id, liftReason: reason.trim() } });
}
