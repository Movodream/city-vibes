import type { Db } from "mongodb";
import { ForbiddenError, ValidationFailed, type Actor } from "./errors";
import { createDraft } from "./services";

const records = (db: Db) => db.collection<{ key: string; itemId?: string; publicId?: string; createdBy: string; createdAt: Date }>("import_records");
let indexed = false;
async function ensure(db: Db) {
  if (indexed) return;
  await records(db).createIndex({ key: 1 }, { unique: true });
  indexed = true;
}

/** Which of these rows were already imported (so a second upload doesn't create copies). */
export async function findImported(db: Db, keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const found = await records(db).find({ key: { $in: keys } }, { projection: { key: 1 } }).toArray();
  return new Set(found.map((f) => f.key));
}

export interface ImportOutcome { key: string; status: "created" | "duplicate" | "failed"; id?: string; publicId?: string; error?: string }

/** Creates one DRAFT per row. Nothing is submitted or published; people still verify and approve each one. */
export async function importDrafts(db: Db, actor: Actor, items: { key: string; content: Record<string, unknown> }[], now = new Date()): Promise<ImportOutcome[]> {
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(actor.role)) throw new ForbiddenError("Only a researcher can import city vibes");
  await ensure(db);
  const out: ImportOutcome[] = [];
  for (const it of items) {
    // Reserve the key first, so two people importing the same file at once can't both create it.
    try { await records(db).insertOne({ key: it.key, createdBy: actor.id, createdAt: now }); }
    catch (e) { if ((e as { code?: number }).code === 11000) { out.push({ key: it.key, status: "duplicate" }); continue; } throw e; }
    try {
      const r = await createDraft(db, actor, it.content, now);
      await records(db).updateOne({ key: it.key }, { $set: { itemId: r.id, publicId: r.publicId } });
      out.push({ key: it.key, status: "created", id: r.id, publicId: r.publicId });
    } catch (e) {
      await records(db).deleteOne({ key: it.key });
      const msg = e instanceof ValidationFailed ? Object.values(e.fieldErrors).flat().join(". ") : e instanceof ForbiddenError ? e.message : (e as Error).message;
      out.push({ key: it.key, status: "failed", error: msg });
    }
  }
  return out;
}
