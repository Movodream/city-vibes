import { getDb, submit, verify, approve, returnOrReject, pause, resume, resolve, withdraw, ValidationFailed, NotFoundError } from "@cv/db";
import { ok, route, jsonBody } from "@/lib/api";

type P = { id: string; action: string };

const str = (v: unknown, field: string) => {
  if (typeof v !== "string" || !v.trim()) throw new ValidationFailed({ [field]: ["Required"] });
  return v;
};
const lockOf = (b: Record<string, unknown>) => {
  if (typeof b.lockVersion !== "number") throw new ValidationFailed({ lockVersion: ["Required (number)"] });
  return b.lockVersion;
};

export const POST = route<P>(async (req, user, { id, action }) => {
  const b = await jsonBody(req).catch(() => ({}) as Record<string, unknown>);
  const db = await getDb();
  switch (action) {
    case "submit": return ok(await submit(db, user, id, lockOf(b)));
    case "verify": {
      const until = b.verifiedUntil ? new Date(String(b.verifiedUntil)) : undefined;
      if (until && Number.isNaN(until.getTime())) throw new ValidationFailed({ verifiedUntil: ["Invalid date"] });
      await verify(db, user, id, { ok: b.ok !== false, verifiedUntil: until, note: typeof b.note === "string" ? b.note : undefined });
      return ok({ verified: b.ok !== false });
    }
    case "approve": await approve(db, user, id, lockOf(b), str(b.revisionId, "revisionId")); return ok({ approved: true });
    case "return": case "reject": await returnOrReject(db, user, id, action, str(b.reason, "reason")); return ok({ [action]: true });
    case "pause": return ok(await pause(db, user, id, lockOf(b), str(b.reason, "reason")));
    case "resume": return ok(await resume(db, user, id, lockOf(b), str(b.reason, "reason")));
    case "resolve": return ok(await resolve(db, user, id, lockOf(b), str(b.reason, "reason")));
    case "withdraw": return ok(await withdraw(db, user, id, lockOf(b), str(b.reason, "reason")));
    default: throw new NotFoundError("Unknown action");
  }
}, { mutation: true });
