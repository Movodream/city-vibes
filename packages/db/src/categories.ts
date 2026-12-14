import type { Db } from "mongodb";
import { CATALOG, defaultPolicy } from "@cv/domain";
import { ForbiddenError, NotFoundError, ValidationFailed, type Actor } from "./errors";

export interface CategoryField { key: string; label: string }
export interface CategoryDoc {
  code: string; name: string; subtypes: string[]; fields?: CategoryField[]; builtin: boolean; active: boolean; sort: number; createdAt: Date; updatedAt: Date;
}
export interface CategoryView { code: string; name: string; subtypes: string[]; fields: CategoryField[] | null; builtin: boolean; active: boolean }

const col = (db: Db) => db.collection<CategoryDoc>("catalog_categories");
let cache: { at: number; list: CategoryView[] } | null = null;
const TTL_MS = 15_000;
export const resetCategoryCache = () => { cache = null; };

/** Built-in categories (as defined in the structure document) with any edits applied, then categories added in Settings. */
export async function getCategories(db: Db): Promise<CategoryView[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.list;
  const stored = await col(db).find().sort({ sort: 1, createdAt: 1 }).toArray();
  const byCode = new Map(stored.map((d) => [d.code, d]));
  const view = (d: CategoryDoc): CategoryView => ({ code: d.code, name: d.name, subtypes: d.subtypes, fields: d.fields ?? null, builtin: d.builtin, active: d.active });
  const list: CategoryView[] = [
    ...CATALOG.map((c) => { const d = byCode.get(c.code); return d ? view(d) : { code: c.code, name: c.name, subtypes: c.subtypes, fields: null, builtin: true, active: true }; }),
    ...stored.filter((d) => !d.builtin && !CATALOG.some((c) => c.code === d.code)).map(view),
  ];
  cache = { at: Date.now(), list };
  return list;
}
export const activeCategories = async (db: Db) => (await getCategories(db)).filter((c) => c.active);

const mustAdmin = (a: Actor) => { if (a.role !== "SUPER_ADMIN") throw new ForbiddenError("Only a super admin can change categories"); };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const lines = (v: string[] | string | undefined) => (Array.isArray(v) ? v : String(v ?? "").split(/\r?\n/)).map((x) => x.trim()).filter(Boolean);

interface Input { name: string; subtypes: string[] | string; fields?: string[] | string; }
function clean(i: Input, existing?: CategoryView) {
  const fe: Record<string, string[]> = {};
  const name = i.name.trim();
  if (name.length < 2 || name.length > 40) fe.name = ["Name must be 2 to 40 characters"];
  const subtypes = [...new Set(lines(i.subtypes))];
  if (subtypes.length < 1) fe.subtypes = ["Add at least one type, one per line"];
  else if (subtypes.length > 25 || subtypes.some((s) => s.length < 2 || s.length > 60)) fe.subtypes = ["Up to 25 types, each 2 to 60 characters"];
  let fields: CategoryField[] | undefined;
  if (i.fields !== undefined) {
    const labels = [...new Set(lines(i.fields))];
    if (labels.length > 12 || labels.some((l) => l.length > 60)) fe.fields = ["Up to 12 extra details, each up to 60 characters"];
    else {
      const old = existing?.fields ?? [];
      const used = new Set<string>();
      fields = labels.map((label) => {
        let key = old.find((o) => o.label.toLowerCase() === label.toLowerCase())?.key ?? slug(label);
        if (!key) key = "field"; let n = 2; const base = key; while (used.has(key)) key = `${base}_${n++}`;
        used.add(key); return { key, label };
      });
    }
  }
  if (Object.keys(fe).length) throw new ValidationFailed(fe);
  return { name, subtypes, fields };
}

export async function createCategory(db: Db, actor: Actor, i: Input, now = new Date()) {
  mustAdmin(actor);
  const { name, subtypes, fields } = clean(i);
  const all = await getCategories(db);
  if (all.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new ValidationFailed({ name: ["A category with this name already exists"] });
  let code = slug(name).toUpperCase().slice(0, 24) || "CATEGORY"; const base = code; let n = 2;
  while (all.some((c) => c.code === code)) code = `${base}_${n++}`;
  await col(db).insertOne({ code, name, subtypes, fields: fields ?? [], builtin: false, active: true, sort: 100 + all.length, createdAt: now, updatedAt: now });
  await db.collection("category_policies").updateOne({ categoryCode: code }, { $setOnInsert: { ...defaultPolicy(code), updatedAt: now, updatedBy: actor.id } }, { upsert: true });
  cache = null;
  return code;
}

export async function updateCategory(db: Db, actor: Actor, code: string, i: Input & { active?: boolean }, now = new Date()) {
  mustAdmin(actor);
  const all = await getCategories(db);
  const cur = all.find((c) => c.code === code);
  if (!cur) throw new NotFoundError("Category not found");
  const { name, subtypes, fields } = clean(i, cur);
  if (all.some((c) => c.code !== code && c.name.toLowerCase() === name.toLowerCase())) throw new ValidationFailed({ name: ["A category with this name already exists"] });
  // The traffic details are checked by a fixed rule, so their list cannot change.
  const nextFields = code === "TRAFFIC" ? undefined : fields;
  const active = i.active ?? cur.active;
  if (!active && all.filter((c) => c.active && c.code !== code).length === 0) throw new ValidationFailed({ active: ["At least one category must stay on"] });
  await col(db).updateOne({ code }, { $set: { name, subtypes, ...(nextFields ? { fields: nextFields } : {}), active, updatedAt: now }, $setOnInsert: { code, builtin: cur.builtin, sort: cur.builtin ? CATALOG.findIndex((c) => c.code === code) : 100, createdAt: now } }, { upsert: true });
  cache = null;
}

export async function setCategoryActive(db: Db, actor: Actor, code: string, active: boolean) {
  const cur = (await getCategories(db)).find((c) => c.code === code);
  if (!cur) throw new NotFoundError("Category not found");
  await updateCategory(db, actor, code, { name: cur.name, subtypes: cur.subtypes, active });
}

export async function deleteCategory(db: Db, actor: Actor, code: string) {
  mustAdmin(actor);
  const cur = (await getCategories(db)).find((c) => c.code === code);
  if (!cur) throw new NotFoundError("Category not found");
  if (cur.builtin) throw new ValidationFailed({ category: ["The eight standard categories can’t be deleted. Turn this one off instead."] });
  const [items, sources, feeds, ctrls, assigns] = await Promise.all([
    db.collection("city_vibe_items").countDocuments({ categoryCode: code }), db.collection("source_registry").countDocuments({ categoryCode: code }),
    db.collection("feed_sources").countDocuments({ categoryCode: code }), db.collection("emergency_controls").countDocuments({ categoryCode: code }), db.collection("assignments").countDocuments({ categoryCode: code }),
  ]);
  const used = items + sources + feeds + ctrls + assigns;
  if (used) throw new ValidationFailed({ category: [`${used} city vibe${used > 1 ? "s, sources or assignments use" : ", source or assignment uses"} this category, so it can’t be deleted. Turn it off instead.`] });
  await col(db).deleteOne({ code });
  await db.collection("category_policies").deleteOne({ categoryCode: code });
  cache = null;
}
