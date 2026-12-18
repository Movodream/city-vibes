"use server";
import { getDb, getCities, getPolicies, findImported, importDrafts } from "@cv/db";
import { loadCategories, activeOnly } from "@/lib/categories";
import { requireUser } from "@/lib/session";
import { ImportError, MAX_BYTES, MAX_ROWS, describeRow, mapRow, readSheet, type RawRow } from "@/lib/import-sheet";
import type { ImportState } from "@/lib/import-types";

const isRaw = (v: unknown): v is RawRow[] => Array.isArray(v) && v.length <= MAX_ROWS && v.every((r) => r && typeof r === "object" && Object.values(r).every((x) => typeof x === "string"));

/** Step 1 reads the file and shows what would happen. Step 2 creates the drafts. */
export async function importAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const user = await requireUser();
  if (!["RESEARCHER", "SUPER_ADMIN"].includes(user.role)) return { error: "Only researchers can import city vibes." };
  const db = await getDb();
  const [cities, policies] = await Promise.all([getCities(db), getPolicies(db)]);
  const now = new Date();
  const ctx = { categories: activeOnly(await loadCategories(db)), cities: cities.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code)), policies, now };

  try {
    if (fd.get("intent") === "import") {
      let raw: unknown; try { raw = JSON.parse(String(fd.get("raw") ?? "")); } catch { raw = null; }
      if (!isRaw(raw)) return { error: "The preview expired. Choose the file again." };
      const mapped = raw.map((r, i) => mapRow(r, i + 1, ctx)).filter((m) => !m.skip && m.content);
      const results = await importDrafts(db, user, mapped.map((m) => ({ key: m.key, content: m.content! })), now);
      const byKey = new Map(mapped.map((m) => [m.key, m]));
      return { done: {
        created: results.filter((r) => r.status === "created").map((r) => ({ n: byKey.get(r.key)!.n, title: byKey.get(r.key)!.title, id: r.id!, publicId: r.publicId! })),
        duplicate: results.filter((r) => r.status === "duplicate").length,
        failed: results.filter((r) => r.status === "failed").map((r) => ({ title: byKey.get(r.key)!.title, error: r.error ?? "Could not be saved" })),
      } };
    }

    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Choose an Excel file first." };
    if (!/\.xlsx$/i.test(file.name)) return { error: "Use an Excel .xlsx file. In Excel, choose Save As → Excel Workbook." };
    if (file.size > MAX_BYTES) return { error: "The file is larger than 5 MB." };
    const { sheet, headerRow, columns, rows } = await readSheet(Buffer.from(await file.arrayBuffer()), [...new Map(ctx.categories.flatMap((c) => c.fields).map((f) => [f.key, f])).values()]);
    const mapped = rows.map((r, i) => mapRow(r, i + 1, ctx));
    const dup = await findImported(db, mapped.filter((m) => !m.skip).map((m) => m.key));
    return { preview: { sheet, headerRow, columns, raw: JSON.stringify(rows), rows: mapped.map((m, i) => ({ fields: m.content ? describeRow(rows[i], m.content) : [],
      n: m.n, cityName: m.cityName, categoryName: m.categoryName, title: m.title, todo: m.todo, guessed: m.guessed,
      state: m.skip ? "skip" : dup.has(m.key) ? "duplicate" : "ready", reason: m.skip,
    })) } };
  } catch (e) {
    if (e instanceof ImportError) return { error: e.message };
    console.error("import failed", (e as Error).message);
    return { error: "Something went wrong while reading the file. Try again, or check that it is a normal .xlsx file." };
  }
}
