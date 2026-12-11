import { redirect } from "next/navigation";
import { getDb, getPolicies, countInbox } from "@cv/db";
import { getUser, clearSessionCookie } from "@/lib/session";
import { CATALOG } from "@cv/domain";
import { Brand, Icon, type IconName } from "@/components/icons";
import { SideNav, Crumb, MobileToggle, type NavGroup } from "@/components/nav";

async function logout() {
  "use server";
  await clearSessionCookie();
  redirect("/login");
}

const SHORT: Record<string, string> = { EVENTS: "Live events", SALES: "Sales & offers", TRAFFIC: "Traffic & road", WEATHER: "Weather", TRANSIT: "Transit & travel", CIVIC: "Civic advisory", SECURITY: "Public order", NEWS: "City news" };
const ROLE: Record<string, string> = {
  SUPER_ADMIN: "Super admin", APPROVER: "Approver", VERIFIER: "DVU / Verifier", RESEARCHER: "Researcher", CITY_MANAGER: "City manager", ANALYST: "Analyst",
};
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "U";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect("/login");
  const canCreate = ["RESEARCHER", "SUPER_ADMIN"].includes(user.role);
  const manager = ["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);
  // One indexed count for the sidebar badge, not a full alert load on every page.
  const scoped = user.role !== "SUPER_ADMIN" && user.cityIds.length > 0;
  const db = await getDb();
  const [waiting, policies, perCat, inboxNew] = await Promise.all([
    db.collection("city_pulse_revisions").countDocuments({ approvalState: "REVIEW", ...(scoped ? { "content.cityId": { $in: user.cityIds } } : {}) }),
    getPolicies(db),
    db.collection("city_pulse_items").aggregate<{ _id: string; n: number }>([...(scoped ? [{ $match: { cityId: { $in: user.cityIds } } }] : []), { $group: { _id: "$categoryCode", n: { $sum: 1 } } }]).toArray(),
    countInbox(db, { id: user.id, role: user.role, cityIds: user.cityIds }),
  ]);
  const catCount = new Map(perCat.map((c) => [c._id, c.n]));

  const groups: NavGroup[] = [
    { title: "OPERATIONS", items: [
      { href: "/city-vibe", label: "Overview", icon: "overview" },
      { href: "/city-vibe/monitoring", label: "Daily monitoring", icon: "monitoring" },
      { href: "/city-vibe/items", label: "All city items", icon: "items" },
      ...(canCreate ? [{ href: "/city-vibe/items/new", label: "Create item", icon: "new" as const }] : []),
      { href: "/city-vibe/inbox", label: "Automated inbox", icon: "inbox", badge: inboxNew },
      { href: "/city-vibe/review", label: "Review queue", icon: "review", badge: waiting },
      { href: "/city-vibe/schedule", label: "Live & schedule", icon: "schedule" },
    ] },
    { title: "CATEGORIES", items: CATALOG.map((c) => ({ href: `/city-vibe/items?cat=${c.code}`, label: SHORT[c.code] ?? c.name, icon: (policies.get(c.code)?.icon ?? "items") as IconName, count: catCount.get(c.code) ?? 0 })) },
    { title: "CONFIGURATION", items: [
      ...(manager ? [{ href: "/city-vibe/masters", label: "Masters & policies", icon: "masters" as const }] : []),
      ...(user.role === "SUPER_ADMIN" ? [{ href: "/city-vibe/team", label: "Team & assignments", icon: "team" as const }] : []),
    ] },
    { title: "REPORTING", items: [
      { href: "/city-vibe/history", label: "History & audit", icon: "history" },
      ...(user.role !== "RESEARCHER" ? [{ href: "/city-vibe/analytics", label: "Analytics", icon: "analytics" as const }] : []),
    ] },
      ];

  return (
    <div className="shell">
      <aside className="sidebar" id="sidebar">
        <Brand />
        <SideNav groups={groups} />
        <div className="sidebarbottom">
          <form action={logout} className="profile">
            <span className="avatar">{initials(user.name)}</span>
            <div style={{ minWidth: 0, flex: 1 }}><strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.name}</strong><div className="tiny">{ROLE[user.role] ?? user.role}</div></div>
            <button className="ghost small" aria-label="Sign out" title="Sign out" style={{ padding: 6 }}><Icon name="logout" /></button>
          </form>
        </div>
      </aside>
      <main className="main">
        <header className="top">
          <div className="row"><MobileToggle /><Crumb /></div>
          <div className="right">
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
