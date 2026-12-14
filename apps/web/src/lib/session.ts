import { redirect } from "next/navigation";
import { cache } from "react";
import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getEnv } from "@cv/config";
import { getDb, getCities, verifyPassword, type Actor } from "@cv/db";
import { setCityNames } from "./format";
import { loadCategories } from "./categories";
import type { Role } from "@cv/domain";

const COOKIE = "cv_session";
const MAX_AGE_S = 8 * 60 * 60;

function key() {
  const s = getEnv().AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set (min 16 chars)");
  return new TextEncoder().encode(s);
}

export interface StaffUser extends Actor { email: string; name: string }

export async function authenticate(email: string, password: string): Promise<string | null> {
  const db = await getDb();
  const u = await db.collection("users").findOne({ email: email.trim().toLowerCase() });
  // Always verify against something so timing doesn't reveal whether the account exists.
  const ok = await verifyPassword(password, u?.passwordHash ?? "scrypt$00$00");
  if (!u || !ok || !u.active) return null;
  return new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(String(u._id))
    .setIssuedAt().setExpirationTime(`${MAX_AGE_S}s`).sign(key());
}

export async function setSessionCookie(token: string) {
  forgetUsers(); // a fresh sign-in always reads the account as it is now
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE_S,
  });
}
export async function clearSessionCookie() { (await cookies()).delete(COOKIE); }

// Short per-process cache: saves a database round trip on every navigation; a disabled or changed account applies within USER_TTL_MS.
const USER_TTL_MS = 10_000;
const userCache = new Map<string, { at: number; user: StaffUser | null }>();

/** Forget cached accounts so a role change, deactivation or reactivation applies at once in this server (other servers catch up within USER_TTL_MS). */
export function forgetUsers() { userCache.clear(); }

/** Current staff user from the signed cookie plus a briefly cached account lookup. */
async function readUser(): Promise<StaffUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (!payload.sub || !ObjectId.isValid(payload.sub)) return null;
    const hit = userCache.get(payload.sub);
    if (hit && Date.now() - hit.at < USER_TTL_MS) return hit.user;
    const db = await getDb();
    const u = await db.collection("users").findOne({ _id: new ObjectId(payload.sub) });
    const user: StaffUser | null = u && u.active ? { id: String(u._id), role: u.role as Role, cityNames: (u.cityNames as string[]) ?? [], email: u.email, name: u.name } : null;
    if (userCache.size > 500) userCache.clear();
    userCache.set(payload.sub, { at: Date.now(), user });
    return user;
  } catch { return null; }
}

/** Memoised per request, so the layout and the page share one database read. */
export const getUser = cache(readUser);

/** For pages and server actions: layout and page render in parallel, so the page must enforce sign-in itself. */
export async function requireUser(): Promise<StaffUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  const db = await getDb();
  const [cities] = await Promise.all([getCities(db), loadCategories(db)]);
  setCityNames(new Map(cities.map((c) => [c.code, c.name])));
  return user;
}
