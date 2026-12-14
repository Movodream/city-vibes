import { ObjectId, type Db } from "mongodb";
import type { Role } from "@cv/domain";
import { hashPassword } from "./password";
import { ForbiddenError, NotFoundError, ValidationFailed, type Actor } from "./errors";

export const ROLES: Role[] = ["RESEARCHER", "VERIFIER", "APPROVER", "CITY_MANAGER", "ANALYST", "SUPER_ADMIN"];

function requireSuperAdmin(actor: Actor) {
  if (actor.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can manage staff");
}

export async function listStaff(db: Db, actor: Actor) {
  requireSuperAdmin(actor);
  return db.collection("users").find({}, { projection: { passwordHash: 0 } }).sort({ createdAt: -1 }).toArray();
}

export async function createStaff(db: Db, actor: Actor, input: { email: string; name: string; role: string; password: string }, now = new Date()) {
  requireSuperAdmin(actor);
  const email = input.email.trim().toLowerCase();
  const errors: Record<string, string[]> = {};
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email = ["Enter a valid email address"];
  if (!input.name.trim()) errors.name = ["Enter a name"];
  if (!ROLES.includes(input.role as Role)) errors.role = ["Choose a role"];
  if (input.password.length < 10) errors.password = ["Use at least 10 characters"];
  if (Object.keys(errors).length) throw new ValidationFailed(errors);
  try {
    await db.collection("users").insertOne({
      email, name: input.name.trim(), role: input.role, cityNames: [], active: true, // an empty list means every city
      passwordHash: await hashPassword(input.password), createdAt: now, createdBy: actor.id,
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new ValidationFailed({ email: ["An account with this email already exists"] });
    throw e;
  }
}

export async function setStaffActive(db: Db, actor: Actor, userId: string, active: boolean) {
  requireSuperAdmin(actor);
  if (!ObjectId.isValid(userId)) throw new NotFoundError("User not found");
  if (userId === actor.id && !active) throw new ValidationFailed({ user: ["You can’t deactivate your own account"] });
  const r = await db.collection("users").updateOne({ _id: new ObjectId(userId) }, { $set: { active } });
  if (!r.matchedCount) throw new NotFoundError("User not found");
}
