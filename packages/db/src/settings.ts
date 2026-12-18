import type { Db } from "mongodb";
import { ForbiddenError, ValidationFailed, type Actor } from "./errors";

export interface AppSettings { dueSoonMinutes: number }
export const DEFAULT_SETTINGS: AppSettings = { dueSoonMinutes: 45 };

const col = (db: Db) => db.collection<{ _id: string } & Partial<AppSettings>>("app_settings");
let cache: { at: number; v: AppSettings } | null = null;

/** Business settings that used to be fixed in code. Anything not saved yet uses the default. */
export async function getSettings(db: Db): Promise<AppSettings> {
  if (cache && Date.now() - cache.at < 15_000) return cache.v;
  const d = await col(db).findOne({ _id: "main" });
  const v: AppSettings = { dueSoonMinutes: d?.dueSoonMinutes ?? DEFAULT_SETTINGS.dueSoonMinutes };
  cache = { at: Date.now(), v };
  return v;
}

export async function saveSettings(db: Db, actor: Actor, input: { dueSoonMinutes: number }) {
  if (actor.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can change general settings");
  const fe: Record<string, string[]> = {};
  if (!Number.isInteger(input.dueSoonMinutes) || input.dueSoonMinutes < 5 || input.dueSoonMinutes > 720) fe.dueSoonMinutes = ["Enter 5 to 720 minutes"];
  if (Object.keys(fe).length) throw new ValidationFailed(fe);
  await col(db).updateOne({ _id: "main" }, { $set: { dueSoonMinutes: input.dueSoonMinutes } }, { upsert: true });
  cache = null;
}
