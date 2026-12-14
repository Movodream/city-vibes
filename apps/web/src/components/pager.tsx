"use client";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { PAGE_SIZES, pageList, type Paging } from "@/lib/paginate";

/** Footer for a table: "Showing 1–25 of 143", rows per page, and page numbers. State lives in the address, so a page can be shared or reloaded. */
export function Pager({ p, keyPrefix = "", noun = "results", onChange }: { p: Paging; keyPrefix?: string; noun?: string; onChange?: (c: { page: number; size: number }) => void }) {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  const go = (changes: Record<string, string>) => {
    if (onChange) { onChange({ page: Number(changes[`${keyPrefix}page`] ?? 1) || 1, size: Number(changes[`${keyPrefix}size`] ?? p.size) || 25 }); return; }
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) { if (v) q.set(k, v); else q.delete(k); }
    router.push(q.size ? `${path}?${q}` : path, { scroll: false });
  };
  if (p.total === 0) return null;
  const pageKey = `${keyPrefix}page`, sizeKey = `${keyPrefix}size`;
  const btn = "inline-grid h-8 min-w-8 place-items-center rounded-lg border bg-white px-2 text-sm font-semibold transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-muted/20 px-4 py-3 text-sm">
      <p className="text-muted-foreground">Showing <strong className="text-foreground">{p.from}–{p.to}</strong> of <strong className="text-foreground">{p.total}</strong> {noun}</p>
      <div className="flex flex-wrap items-center gap-3">
        {p.total > PAGE_SIZES[0] && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Rows per page
            <select aria-label="Rows per page" value={p.size} onChange={(e) => go({ [sizeKey]: onChange ? e.target.value : e.target.value === "25" ? "" : e.target.value, [pageKey]: "" })} className="h-8 rounded-lg border bg-white px-2 text-sm font-semibold text-foreground">
              {PAGE_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>)}
        {p.pages > 1 && (
          <nav aria-label="Pages" className="flex items-center gap-1">
            <button className={btn} aria-label="Previous page" disabled={p.page <= 1} onClick={() => go({ [pageKey]: String(p.page - 1) })}><LuChevronLeft /></button>
            {pageList(p.page, p.pages).map((n, i) => n === "…"
              ? <span key={`e${i}`} className="px-1 text-muted-foreground">…</span>
              : <button key={n} aria-current={n === p.page ? "page" : undefined} onClick={() => go({ [pageKey]: String(n) })}
                  className={cn(btn, n === p.page && "border-transparent bg-brand-gradient text-white hover:bg-brand-gradient")}>{n}</button>)}
            <button className={btn} aria-label="Next page" disabled={p.page >= p.pages} onClick={() => go({ [pageKey]: String(p.page + 1) })}><LuChevronRight /></button>
          </nav>)}
      </div>
    </div>
  );
}
