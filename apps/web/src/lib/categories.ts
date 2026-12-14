import "server-only";
import type { Db } from "mongodb";
import { getCategories } from "@cv/db";
import { registerCategoryNames } from "@cv/domain";
import { DETAIL_FIELDS, type CategoryDef } from "./item-fields";

/** Every category (including ones turned off), with its extra details resolved. */
export async function loadCategories(db: Db): Promise<CategoryDef[]> {
  const list = (await getCategories(db)).map((c): CategoryDef => ({ code: c.code, name: c.name, subtypes: c.subtypes, fields: c.fields ?? DETAIL_FIELDS[c.code] ?? [], builtin: c.builtin, active: c.active }));
  registerCategoryNames(new Map(list.map((c) => [c.code, c.name])));
  return list;
}
export const activeOnly = (list: CategoryDef[]) => list.filter((c) => c.active);
