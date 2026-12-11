import type { Db } from "mongodb";
import { DEFAULT_POLICIES, defaultPolicy, policySchema, CATALOG, type CategoryPolicy } from "@cv/domain";
import { ForbiddenError, ValidationFailed, type Actor } from "./errors";

interface PolicyDoc extends CategoryPolicy { updatedAt: Date; updatedBy: string }

const col = (db: Db) => db.collection<PolicyDoc>("category_policies");

// Policies change rarely and are read on every submit/approve and most admin pages: keep them for a short while per process.
let cache: { at: number; map: Map<string, CategoryPolicy> } | null = null;
const TTL_MS = 30_000;

/** Defaults merged with whatever has been edited. Always returns every category. */
export async function getPolicies(db: Db): Promise<Map<string, CategoryPolicy>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.map;
  const stored = await col(db).find().toArray();
  const map = new Map<string, CategoryPolicy>(DEFAULT_POLICIES.map((p) => [p.categoryCode, p]));
  for (const s of stored) {
    const { updatedAt: _a, updatedBy: _b, ...p } = s as PolicyDoc & { _id?: unknown };
    delete (p as { _id?: unknown })._id;
    map.set(s.categoryCode, { ...defaultPolicy(s.categoryCode), ...p });
  }
  cache = { at: Date.now(), map };
  return map;
}

export async function getPolicy(db: Db, categoryCode: string): Promise<CategoryPolicy> {
  return (await getPolicies(db)).get(categoryCode) ?? defaultPolicy(categoryCode);
}

export async function savePolicy(db: Db, actor: Actor, input: unknown, now = new Date()) {
  if (actor.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can change category policies");
  const parsed = policySchema.safeParse(input);
  if (!parsed.success) {
    const fe: Record<string, string[]> = {};
    for (const i of parsed.error.issues) (fe[i.path.join(".") || "_"] ??= []).push(i.message);
    throw new ValidationFailed(fe);
  }
  if (!CATALOG.some((c) => c.code === parsed.data.categoryCode)) throw new ValidationFailed({ categoryCode: ["Unknown category"] });
  await col(db).updateOne({ categoryCode: parsed.data.categoryCode }, { $set: { ...parsed.data, updatedAt: now, updatedBy: actor.id } }, { upsert: true });
  cache = null;
}

/** Idempotent: writes defaults only for categories that have no stored policy yet. */
export async function seedPolicies(db: Db, now = new Date()) {
  await col(db).createIndex({ categoryCode: 1 }, { unique: true });
  await Promise.all(DEFAULT_POLICIES.map((p) => col(db).updateOne({ categoryCode: p.categoryCode }, { $setOnInsert: { ...p, updatedAt: now, updatedBy: "seed" } }, { upsert: true })));
}
