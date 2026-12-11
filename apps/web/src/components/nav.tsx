"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { categoryName } from "@cv/domain";
import { Icon, type IconName } from "./icons";

export interface NavItem { href: string; label: string; icon: IconName; badge?: number; count?: number }
export interface NavGroup { title: string; items: NavItem[] }

const active = (path: string, href: string) => (href === "/city-vibe" ? path === href : path === href || path.startsWith(href + "/"));

export function SideNav({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  // "Create item" lives under /items/new, so "All city items" must not light up for it.
  const cat = useSearchParams().get("cat");
  // Category workspaces share /items with the full list, so the query decides which one is lit.
  const isActive = (href: string) => {
    const [p, q] = href.split("?");
    if (q) return path === p && cat === new URLSearchParams(q).get("cat");
    if (href === "/city-vibe/items") return !cat && (path === href || (path.startsWith(href + "/") && !path.startsWith("/city-vibe/items/new")));
    return active(path, href);
  };
  return (
    <nav aria-label="Main">
      {groups.map((g) => (
        <div key={g.title}>
          <div className="navlabel">{g.title}</div>
          <div className="nav">
            {g.items.map((i) => (
              <Link key={i.href} href={i.href} className={`navlink ${isActive(i.href) ? "active" : ""}`} aria-current={isActive(i.href) ? "page" : undefined}
                onClick={() => document.getElementById("sidebar")?.classList.remove("open")}>
                <Icon name={i.icon} />{i.label}
                {i.badge ? <span className="num">{i.badge}</span> : i.count ? <span className="cnt">{i.count}</span> : null}
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

const CRUMBS: [string, string][] = [
  ["/city-vibe/monitoring", "Daily monitoring"], ["/city-vibe/items/new", "Create item"], ["/city-vibe/items", "All city items"], ["/city-vibe/review", "Review queue"], ["/city-vibe/inbox", "Automated inbox"],
  ["/city-vibe/schedule", "Live & schedule"], ["/city-vibe/masters", "Masters & policies"], ["/city-vibe/team", "Team & assignments"],
  ["/city-vibe/history", "History & audit"], ["/city-vibe/analytics", "Analytics"], ["/city-vibe/customer", "Customer app"],
];

export function Crumb() {
  const path = usePathname();
  const cat = useSearchParams().get("cat");
  const hit = CRUMBS.find(([p]) => path === p || path.startsWith(p + "/"));
  const label = path === "/city-vibe/items" && cat ? categoryName(cat) : path.endsWith("/edit") ? "Edit item" : path.startsWith("/city-vibe/items/") && !path.startsWith("/city-vibe/items/new") ? "Item detail" : (hit?.[1] ?? "Overview");
  return (
    <div className="crumb">Workspace <span>›</span> City Vibe <span>›</span> <strong>{label}</strong></div>
  );
}

export function MobileToggle() {
  return <button className="mobiletoggle small" aria-label="Open menu" onClick={() => document.getElementById("sidebar")?.classList.toggle("open")}>☰</button>;
}
