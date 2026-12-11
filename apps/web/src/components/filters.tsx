"use client";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useRef } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Radix items can't have an empty value, so "no filter" travels as a sentinel.
const ALL = "__all__";

function useSetParam() {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  return (name: string, value: string) => {
    const q = new URLSearchParams(sp.toString());
    if (value) q.set(name, value); else q.delete(name);
    router.replace(q.size ? `${path}?${q}` : path);
  };
}

export function FilterSelect({ name, value, label, options }: { name: string; value: string; label: string; options: [string, string][] }) {
  const set = useSetParam();
  return (
    <Select value={value || ALL} onValueChange={(v) => set(name, v === ALL ? "" : v)}>
      <SelectTrigger aria-label={label} className="h-10 min-w-[150px] rounded-[10px] bg-white"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([v, l]) => <SelectItem key={v || ALL} value={v || ALL}>{l}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export function FilterSearch({ name, value, placeholder }: { name: string; value: string; placeholder: string }) {
  const set = useSetParam();
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <input type="search" aria-label={placeholder} placeholder={placeholder} defaultValue={value}
      onChange={(e) => { const v = e.target.value; clearTimeout(t.current); t.current = setTimeout(() => set(name, v), 300); }} />
  );
}

export function FilterDate({ name, value }: { name: string; value: string }) {
  const set = useSetParam();
  return <input type="date" aria-label="Date" value={value} onChange={(e) => set(name, e.target.value)} />;
}
