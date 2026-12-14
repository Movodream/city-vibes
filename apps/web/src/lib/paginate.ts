export const PAGE_SIZES = [10, 25, 50, 100] as const;
export interface Paging { page: number; size: number; total: number; pages: number; skip: number; from: number; to: number }

/** Reads ?page and ?size (with optional prefix for pages that hold several tables) and clamps them to what exists. */
export function paging(sp: Record<string, string | undefined>, total: number, key = ""): Paging {
  const sizeIn = Number(sp[`${key}size`]);
  const size = (PAGE_SIZES as readonly number[]).includes(sizeIn) ? sizeIn : 25;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Math.floor(Number(sp[`${key}page`])) || 1), pages);
  const skip = (page - 1) * size;
  return { page, size, total, pages, skip, from: total ? skip + 1 : 0, to: Math.min(total, skip + size) };
}
/** For lists already in memory. */
export const slicePage = <T,>(rows: T[], p: Paging) => rows.slice(p.skip, p.skip + p.size);
/** Page numbers to show: 1 … 4 5 6 … 20 */
export function pageList(page: number, pages: number): (number | "…")[] {
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const out: (number | "…")[] = []; let last = 0;
  for (const n of [...set].sort((a, b) => a - b)) { if (n - last > 1) out.push("…"); out.push(n); last = n; }
  return out;
}
