"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon, type IconName } from "./icons";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";

export interface NavItem { href: string; label: string; icon: IconName; badge?: number; count?: number }
export interface NavGroup { title: string; items: NavItem[] }

const active = (path: string, href: string) => (href === "/city-vibe" ? path === href : path === href || path.startsWith(href + "/"));

export function SideNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  // "New city vibe" lives under /items/new, so "City Vibes" must not light up for it.
  const isActive = (href: string) => (href === "/city-vibe/items" ? path === href || (path.startsWith(href + "/") && !path.startsWith("/city-vibe/items/new") && !path.startsWith("/city-vibe/items/import")) : active(path, href));
  return (
    <nav aria-label="Main" className="flex-1">
      {groups.map((g) => (
        <div key={g.title}>
          <div className="px-2.5 pt-3.5 pb-1.5 text-[11px] font-bold tracking-wider text-muted-foreground/80 uppercase">{g.title}</div>
          <div className="flex flex-col gap-0.5">
            {g.items.map((i) => {
              const on = isActive(i.href);
              return (
                <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
                  onClick={() => document.getElementById("sidebar")?.removeAttribute("data-open")}
                  className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-sm font-semibold transition-colors [&_svg]:size-[18px] [&_svg]:shrink-0",
                    on ? "bg-gradient-to-r from-brand-blue/15 to-brand-purple/10 text-[#0b6fc0] shadow-[inset_3px_0_0_0_var(--brand-blue)] [&_svg]:text-brand-purple"
                       : "text-slate-600 hover:bg-slate-100 hover:text-foreground [&_svg]:text-slate-400 hover:[&_svg]:text-brand-blue")}>
                  <Icon name={i.icon} />{i.label}
                  {i.badge ? <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-brand-pink px-1.5 text-[11px] font-bold text-white">{i.badge}</span>
                    : i.count ? <span className={cn("ml-auto rounded-md px-1.5 text-[11px] font-semibold", on ? "bg-white text-[#0b6fc0]" : "bg-slate-100 text-slate-500")}>{i.count}</span> : null}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

const CRUMBS: [string, string][] = [
  ["/city-vibe/monitoring", "Daily checks"], ["/city-vibe/items/new", "New city vibe"], ["/city-vibe/items/import", "Import from Excel"], ["/city-vibe/items", "City Vibes"], ["/city-vibe/review", "Review queue"], ["/city-vibe/inbox", "Automated inbox"],
  ["/city-vibe/masters", "Settings"], ["/city-vibe/team", "Team"], ["/city-vibe/history", "History"], ["/city-vibe/customer", "Customer preview"],
];

export function Crumb() {
  const path = usePathname();
  const hit = CRUMBS.find(([p]) => path === p || path.startsWith(p + "/"));
  const label = path.endsWith("/edit") ? "Edit city vibe" : path.startsWith("/city-vibe/items/") && !path.startsWith("/city-vibe/items/new") && !path.startsWith("/city-vibe/items/import") ? "City Vibe" : (hit?.[1] ?? "Overview");
  return (
    <div className="flex min-w-0 items-center gap-2 truncate text-sm text-muted-foreground">
      <span className="hidden sm:inline">City Vibe <span>›</span></span> <strong className="truncate font-semibold text-foreground">{label}</strong>
    </div>
  );
}

export function MobileToggle() {
  return (
    <Button variant="outline" size="icon-sm" className="md:hidden" aria-label="Open menu"
      onClick={() => { const s = document.getElementById("sidebar"); if (s?.hasAttribute("data-open")) s.removeAttribute("data-open"); else s?.setAttribute("data-open", "true"); }}>☰</Button>
  );
}

/** Dims the page behind the open mobile menu; tapping it, or pressing Escape, closes the menu. */
export function DrawerBackdrop() {
  const close = () => document.getElementById("sidebar")?.removeAttribute("data-open");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return <button type="button" aria-label="Close menu" tabIndex={-1} onClick={close} className="fixed inset-0 z-40 hidden bg-slate-900/40 backdrop-blur-[1px] peer-data-[open=true]:block md:peer-data-[open=true]:hidden" />;
}

/** Goes back to the page the person came from; opens the Overview if there is nowhere to go back to. Hidden on the Overview itself. */
export function BackButton({ className }: { className?: string }) {
  const router = useRouter();
  const path = usePathname();
  // Only go "back" when the person has already moved between pages in the app; otherwise browser-back would leave it.
  const moved = useRef(false), last = useRef(path);
  useEffect(() => { if (last.current !== path) { moved.current = true; last.current = path; } }, [path]);
  if (path === "/city-vibe") return null;
  return (
    <Button type="button" variant="ghost" size="sm" className={className} aria-label="Go back"
      onClick={() => { if (moved.current) router.back(); else router.push("/city-vibe"); }}>
      ← Back
    </Button>
  );
}
