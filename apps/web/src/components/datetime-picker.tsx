"use client";
import { useState } from "react";
import { LuCalendarClock, LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { NativeSelect } from "./ui/native-select";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const pad = (n: number) => String(n).padStart(2, "0");

interface Parts { y: number; mo: number; d: number; h: number; m: number } // mo is 0-11, h is 0-23

/** "2026-12-16T18:05" -> parts. Local wall-clock time only, so no timezone shift is ever applied here. */
function parse(value: string): Parts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  return m ? { y: +m[1]!, mo: +m[2]! - 1, d: +m[3]!, h: +m[4]!, m: +m[5]! } : null;
}
const build = (p: Parts) => `${p.y}-${pad(p.mo + 1)}-${pad(p.d)}T${pad(p.h)}:${pad(p.m)}`;
const h12 = (h: number) => h % 12 || 12;
const show = (p: Parts) => `${p.d} ${MONTHS[p.mo]!.slice(0, 3)} ${p.y}, ${h12(p.h)}:${pad(p.m)} ${p.h >= 12 ? "PM" : "AM"}`;

/** One field for a date and a time. It opens a calendar with an hour, minute and AM/PM row. The form receives one value, "YYYY-MM-DDTHH:mm". */
export function DateTimePicker({ name, value, onChange, label, clearable }: {
  name?: string; value: string; onChange: (v: string) => void; label: string; clearable?: boolean;
}) {
  const cur = parse(value);
  const today = new Date();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ y: number; mo: number }>({ y: cur?.y ?? today.getFullYear(), mo: cur?.mo ?? today.getMonth() });

  const set = (patch: Partial<Parts>) => {
    // First pick of a day starts at the next full hour, shown and editable in the same panel.
    const base: Parts = cur ?? { y: view.y, mo: view.mo, d: today.getDate(), h: (today.getHours() + 1) % 24, m: 0 };
    onChange(build({ ...base, ...patch }));
  };
  const shift = (by: number) => setView((v) => { const t = new Date(v.y, v.mo + by, 1); return { y: t.getFullYear(), mo: t.getMonth() }; });

  const first = new Date(view.y, view.mo, 1).getDay();
  const count = new Date(view.y, view.mo + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const isSel = (d: number) => cur && cur.y === view.y && cur.mo === view.mo && cur.d === d;
  const isToday = (d: number) => today.getFullYear() === view.y && today.getMonth() === view.mo && today.getDate() === d;

  return (
    <>
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o && cur) setView({ y: cur.y, mo: cur.mo }); }}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={label}
            className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30">
            <span className={cn("truncate", !cur && "text-muted-foreground")}>{cur ? show(cur) : "Pick date and time"}</span>
            <LuCalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[19rem] p-3">
          <div className="mb-2 flex items-center justify-between">
            <Button type="button" variant="ghost" size="sm" className="size-8 px-0" aria-label="Previous month" onClick={() => shift(-1)}><LuChevronLeft className="size-4" /></Button>
            <div className="text-sm font-bold" aria-live="polite">{MONTHS[view.mo]} {view.y}</div>
            <Button type="button" variant="ghost" size="sm" className="size-8 px-0" aria-label="Next month" onClick={() => shift(1)}><LuChevronRight className="size-4" /></Button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">{DAYS.map((d) => <div key={d} className="py-1">{d}</div>)}</div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-sm">
            {cells.map((d, i) => d === null ? <div key={`e${i}`} /> : (
              <button key={d} type="button" aria-label={`${d} ${MONTHS[view.mo]} ${view.y}`} aria-pressed={Boolean(isSel(d))} onClick={() => set({ y: view.y, mo: view.mo, d })}
                className={cn("mx-auto grid size-9 place-items-center rounded-lg transition-colors hover:bg-slate-100", isToday(d) && "font-bold text-sky-700 ring-1 ring-sky-200", isSel(d) && "bg-brand-gradient font-semibold text-white ring-0 hover:bg-brand-gradient")}>{d}</button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-[1fr_1fr_auto] items-center gap-2 border-t pt-3">
            <NativeSelect aria-label="Hour" value={cur ? String(h12(cur.h)) : ""} disabled={!cur} className="pl-3 pr-8"
              onChange={(e) => set({ h: (Number(e.target.value) % 12) + (cur && cur.h >= 12 ? 12 : 0) })}>
              {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
            </NativeSelect>
            <NativeSelect aria-label="Minute" value={cur ? pad(cur.m) : ""} disabled={!cur} className="pl-3 pr-8" onChange={(e) => set({ m: Number(e.target.value) })}>
              {MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
            </NativeSelect>
            <div className="flex overflow-hidden rounded-md border" role="group" aria-label="AM or PM">
              {(["AM", "PM"] as const).map((ap) => {
                const on = cur ? (cur.h >= 12 ? "PM" : "AM") === ap : false;
                return <button key={ap} type="button" disabled={!cur} aria-pressed={on} onClick={() => cur && set({ h: (cur.h % 12) + (ap === "PM" ? 12 : 0) })}
                  className={cn("h-9 px-3 text-sm font-semibold transition-colors disabled:opacity-50", on ? "bg-brand-gradient text-white" : "hover:bg-slate-100")}>{ap}</button>;
              })}
            </div>
          </div>
          {!cur && <p className="mt-2 text-xs text-muted-foreground">Choose a day, then set the time.</p>}
          <div className="mt-3 flex items-center justify-between">
            {clearable && cur ? <Button type="button" variant="ghost" size="sm" onClick={() => { onChange(""); setOpen(false); }}>Clear</Button> : <span />}
            <Button type="button" variant="default" size="sm" onClick={() => setOpen(false)}>Done</Button>
          </div>
        </PopoverContent>
      </Popover>
      {name && <input type="hidden" name={name} value={value} />}
    </>
  );
}
