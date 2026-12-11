import { getDb, getItemDetail, editDraft, ValidationFailed } from "@cv/db";
import { ok, route, jsonBody } from "@/lib/api";

type P = { id: string };

export const GET = route<P>(async (_req, user, { id }) => ok(await getItemDetail(await getDb(), user, id)));

export const PATCH = route<P>(async (req, user, { id }) => {
  const body = await jsonBody(req);
  const { lockVersion, content } = body as { lockVersion?: unknown; content?: unknown };
  if (typeof lockVersion !== "number") throw new ValidationFailed({ lockVersion: ["Required (number)"] });
  if (!content || typeof content !== "object" || Array.isArray(content)) throw new ValidationFailed({ content: ["Required (object)"] });
  return ok(await editDraft(await getDb(), user, id, lockVersion, content as Record<string, unknown>));
}, { mutation: true });
