"use client";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Radix items can't have an empty value, so "no filter" travels as a sentinel.
const ALL = "__all__";

function useSetParam() {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  return (name: string, value: string) => {
    const q = new URLSearchParams(sp.toString());
    if (value) q.set(name, value); else q.delete(name);
    for (const k of [...q.keys()]) if (k === "page" || k.endsWith("page")) q.delete(k); // back to the first page whenever a filter changes
    router.replace(q.size ? `${path}?${q}` : path);
  };
}

export function FilterSelect({ name, value, label, options }: { name: string; value: string; label: string; options: [string, string][] }) {
  const set = useSetParam();
  return (
    <Select value={value || ALL} onValueChange={(v) => set(name, v === ALL ? "" : v)}>
      <SelectTrigger aria-label={label} className="min-w-[150px] bg-white"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([v, l]) => <SelectItem key={v || ALL} value={v || ALL}>{l}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export function FilterSearch({ name, value, placeholder }: { name: string; value: string; placeholder: string }) {
  const set = useSetParam();
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <Input type="search" aria-label={placeholder} placeholder={placeholder} defaultValue={value} className="min-w-[200px] flex-1 bg-white"
      onChange={(e) => { const v = e.target.value; clearTimeout(t.current); t.current = setTimeout(() => set(name, v), 300); }} />
  );
}

/** Appears when any filter is set; removes the given filters and keeps everything else (tab, page size). */
export function ClearFilters({ names }: { names: string[] }) {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  if (!names.some((n) => sp.get(n))) return null;
  return <button type="button" className="rounded-lg px-2.5 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-50" onClick={() => { const q = new URLSearchParams(sp.toString()); for (const n of names) q.delete(n); for (const k of [...q.keys()]) if (k.endsWith("page")) q.delete(k); router.replace(q.size ? `${path}?${q}` : path); }}>Clear filters</button>;
}

export function FilterDate({ name, value }: { name: string; value: string }) {
  const set = useSetParam();
  return <Input type="date" aria-label="Date" value={value} onChange={(e) => set(name, e.target.value)} className="w-auto bg-white" />;
}
