import { redirect } from "next/navigation";
import { after } from "next/server";
import { pollIfWorkerDown } from "@/lib/auto-poll";
import Link from "next/link";
import { getDb, countInbox } from "@cv/db";
import { getUser, clearSessionCookie } from "@/lib/session";
import { Brand, Icon } from "@/components/icons";
import { SideNav, Crumb, MobileToggle, DrawerBackdrop, BackButton, type NavGroup } from "@/components/nav";
import { Button } from "@/components/ui/button";

async function logout() {
  "use server";
  await clearSessionCookie();
  redirect("/login");
}

const ROLE: Record<string, string> = {
  SUPER_ADMIN: "Super admin", APPROVER: "Approver", VERIFIER: "Verifier", RESEARCHER: "Researcher", CITY_MANAGER: "City manager", ANALYST: "Analyst",
};
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "U";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect("/login");
  after(pollIfWorkerDown);
  const canCreate = ["RESEARCHER", "SUPER_ADMIN"].includes(user.role);
  const manager = ["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);
  // One indexed count for the sidebar badge, not a full city vibe load on every page.
  const scoped = user.role !== "SUPER_ADMIN" && user.cityNames.length > 0;
  const db = await getDb();
  const [waiting, inboxNew] = await Promise.all([
    db.collection("city_vibe_revisions").countDocuments({ approvalState: "REVIEW", ...(scoped ? { "content.cityName": { $in: user.cityNames } } : {}) }),
    countInbox(db, { id: user.id, role: user.role, cityNames: user.cityNames }),
  ]);

  const groups: NavGroup[] = [
    { title: "WORK", items: [
      { href: "/city-vibe", label: "Overview", icon: "overview" },
      { href: "/city-vibe/items", label: "City Vibes", icon: "items" },
      { href: "/city-vibe/inbox", label: "Automated inbox", icon: "inbox", badge: inboxNew },
      { href: "/city-vibe/review", label: "Review queue", icon: "review", badge: waiting },
      { href: "/city-vibe/monitoring", label: "Daily checks", icon: "monitoring" },
    ] },
    { title: "ADMIN", items: [
      ...(manager ? [{ href: "/city-vibe/masters", label: "Settings", icon: "masters" as const }] : []),
      ...(user.role === "SUPER_ADMIN" ? [{ href: "/city-vibe/team", label: "Team", icon: "team" as const }] : []),
      { href: "/city-vibe/history", label: "History", icon: "history" },
      { href: "/city-vibe/customer", label: "Customer preview", icon: "customer" },
    ] },
  ];

  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside id="sidebar" className="peer fixed inset-y-0 left-0 z-50 hidden w-[232px] flex-col overflow-y-auto border-r bg-gradient-to-b from-white from-60% to-[#fbf9ff] px-3 pt-3.5 pb-0 shadow-xl data-[open=true]:flex md:sticky md:top-0 md:flex md:h-screen md:shadow-none">
        <Brand />
        {canCreate && <Button asChild variant="default" className="mb-2.5 w-full"><Link href="/city-vibe/items/new">+ New city vibe</Link></Button>}
        <SideNav groups={groups} />
        <form action={logout} className="sticky bottom-0 -mx-3 mt-3 flex items-center gap-2.5 border-t bg-white/95 px-3 py-3 backdrop-blur">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-violet-100 text-xs font-bold text-brand-purple">{initials(user.name)}</span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-sm">{user.name}</strong>
            <div className="text-xs text-muted-foreground">{ROLE[user.role] ?? user.role}</div>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Sign out" title="Sign out"><Icon name="logout" /></Button>
        </form>
      </aside>
      <DrawerBackdrop />
      <main className="min-w-0">
        <header className="sticky top-0 z-30 flex h-[52px] items-center gap-3 border-b bg-white/80 px-4 backdrop-blur md:px-6">
          <MobileToggle /><BackButton className="shrink-0" /><Crumb />
          <span aria-hidden className="bg-brand-line absolute inset-x-0 -bottom-px h-0.5 opacity-90" />
        </header>
        <div className="mx-auto max-w-[1600px] px-4 pt-5 pb-7 md:px-6">{children}</div>
      </main>
    </div>
  );
}
