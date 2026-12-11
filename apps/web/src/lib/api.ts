import "server-only";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { randomUUID } from "node:crypto";
import { getEnv } from "@cv/config";
import { TransitionError } from "@cv/domain";
import { ConflictError, ForbiddenError, NotFoundError, ValidationFailed } from "@cv/db";
import { getUser, type StaffUser } from "./session";
import { rateLimit } from "./ratelimit";

export const ok = (data: unknown, init?: { status?: number; meta?: Record<string, unknown> }) =>
  NextResponse.json({ data, meta: { serverTime: new Date().toISOString(), ...init?.meta } }, { status: init?.status ?? 200 });

function err(status: number, code: string, message: string, requestId: string, fieldErrors?: Record<string, string[]>) {
  return NextResponse.json({ error: { code, message, fieldErrors, requestId } }, { status });
}

/** Cookie-auth mutations must come from our own origin (CSRF defence in depth on top of SameSite=Lax). */
async function assertSameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return; // non-browser clients (curl, tests) send no Origin
  const allowed = new Set([new URL(getEnv().APP_ORIGIN).origin, `http://${h.get("host")}`, `https://${h.get("host")}`]);
  if (!allowed.has(origin)) throw new ForbiddenError("Cross-origin request blocked");
}

type Ctx<P> = { params: Promise<P> };

/** Wraps a handler: auth, origin check, consistent error envelope. */
export function route<P = Record<string, never>>(
  fn: (req: Request, user: StaffUser, params: P) => Promise<NextResponse>,
  opts: { mutation?: boolean } = {},
) {
  return async (req: Request, ctx: Ctx<P>) => {
    const requestId = randomUUID();
    try {
      if (opts.mutation) await assertSameOrigin();
      const user = await getUser();
      if (!user) return err(401, "UNAUTHENTICATED", "Sign in required", requestId);
      const rl = rateLimit(`api:${user.id}:${opts.mutation ? "w" : "r"}`, opts.mutation ? 60 : 300, 60_000);
      if (!rl.ok) { const r = err(429, "RATE_LIMITED", "Too many requests. Try again shortly.", requestId); r.headers.set("Retry-After", String(rl.retryAfter)); return r; }
      return await fn(req, user, await ctx.params);
    } catch (e) {
      if (e instanceof ValidationFailed) return err(422, "VALIDATION_ERROR", "Validation failed", requestId, e.fieldErrors);
      if (e instanceof ForbiddenError) return err(403, "FORBIDDEN", e.message, requestId);
      if (e instanceof NotFoundError) return err(404, "NOT_FOUND", e.message, requestId);
      if (e instanceof ConflictError) return err(409, "CONFLICT", e.message, requestId);
      if (e instanceof TransitionError) return err(422, "INVALID_TRANSITION", e.message, requestId);
      if (e instanceof SyntaxError) return err(400, "MALFORMED_JSON", "Malformed request body", requestId);
      console.error({ requestId, err: e });
      return err(503, "INTERNAL", "Temporary failure", requestId);
    }
  };
}

export async function jsonBody(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json();
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new SyntaxError("body must be an object");
  return b as Record<string, unknown>;
}
