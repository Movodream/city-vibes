import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Db } from "mongodb";
import { getDb, updateStaff, deleteStaff, listStaff, createStaff, setStaffActive, ValidationFailed, ForbiddenError, NotFoundError } from "@cv/db";
import { requireUser, forgetUsers, type StaffUser } from "@/lib/session";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import { FilterSearch, FilterSelect, ClearFilters } from "@/components/filters";
import { Card, Details, Empty, ErrorBar, Field, FilterBar, OkBar, PageHead, Tag } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Pop } from "@/components/pop";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

// Roles decide what a person may do in the review process, so they stay in code. Everyone works in every city.
const ROLES: [string, string, string][] = [
  ["RESEARCHER", "Researcher", "Creates city vibes and sends them for review"],
  ["VERIFIER", "Verifier", "Checks the evidence behind a city vibe"],
  ["APPROVER", "Approver", "Approves city vibes so customers can see them"],
  ["CITY_MANAGER", "City manager", "Returns or pauses city vibes and can withdraw content"],
  ["ANALYST", "Analyst", "Can look, but not change anything"],
  ["SUPER_ADMIN", "Super admin", "Everything, including Settings and Team"],
];
const roleName = (r: string) => ROLES.find((x) => x[0] === r)?.[1] ?? r;
const roleHelp = (r: string) => ROLES.find((x) => x[0] === r)?.[2] ?? "";
const initials = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
const text = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Runs a change, then returns to the page with the result. */
async function act(ok: string, f: (user: StaffUser, db: Db) => Promise<unknown>) {
  const user = await requireUser();
  let msg = "";
  try { await f(user, await getDb()); forgetUsers(); }
  catch (e) {
    if (e instanceof ValidationFailed) msg = Object.values(e.fieldErrors).flat().join(". ");
    else if (e instanceof ForbiddenError || e instanceof NotFoundError) msg = e.message;
    else throw e;
  }
  redirect(`/city-vibe/team?${msg ? `error=${encodeURIComponent(msg)}` : `ok=${encodeURIComponent(ok)}`}`);
}

async function invite(f: FormData) { "use server"; await act("Account created. Share the temporary password securely.", (u, db) => createStaff(db, u, { email: text(f, "email"), name: text(f, "name"), role: text(f, "role"), password: text(f, "password") })); }
async function edit(f: FormData) { "use server"; await act("Saved.", (u, db) => updateStaff(db, u, text(f, "id"), { name: text(f, "name"), role: text(f, "role") })); }
async function toggle(f: FormData) { "use server"; await act("Saved.", (u, db) => setStaffActive(db, u, text(f, "id"), f.get("active") === "1")); }
async function remove(f: FormData) { "use server"; await act("Person deleted.", (u, db) => deleteStaff(db, u, text(f, "id"))); }

type Sp = { error?: string; ok?: string; page?: string; size?: string; q?: string; role?: string; state?: string };

export default async function Team({ searchParams }: { searchParams: Promise<Sp> }) {
  const user = await requireUser();
  if (user.role !== "SUPER_ADMIN") redirect("/city-vibe");
  const sp = await searchParams;
  const everyone = (await listStaff(await getDb(), user)).filter((s) => !s.system);

  const term = (sp.q ?? "").trim().toLowerCase();
  const people = everyone.filter((s) =>
    (!term || `${s.name} ${s.email}`.toLowerCase().includes(term)) && (!sp.role || s.role === sp.role) && (!sp.state || (sp.state === "active") === Boolean(s.active)));
  const pg = paging(sp, people.length);
  const roleHref = (r: string) => `/city-vibe/team${r ? `?role=${r}` : ""}`;
  const count = (r: string) => everyone.filter((s) => !r || s.role === r).length;

  const personForm = (s?: (typeof everyone)[number]) => (
    <>
      {s && <input type="hidden" name="id" value={String(s._id)} />}
      <Field label="Name"><Input name="name" required defaultValue={s ? String(s.name) : undefined} placeholder="Full name" /></Field>
      {!s && <Field label="Work email"><Input name="email" type="email" required placeholder="name@company.com" /></Field>}
      <Field label="Role" hint={s ? undefined : "What they can do. You can change it later."}>
        <NativeSelect name="role" defaultValue={s ? String(s.role) : "RESEARCHER"} disabled={s && String(s._id) === user.id}>{ROLES.map(([v, l, h]) => <option key={v} value={v}>{l} — {h}</option>)}</NativeSelect>
      </Field>
      {s && String(s._id) === user.id && <input type="hidden" name="role" value={String(s.role)} />}
      {!s && <Field label="Temporary password" hint="At least 10 characters. They can use it to sign in."><Input name="password" required minLength={10} autoComplete="off" /></Field>}
    </>
  );

  return (
    <>
      <PageHead title="Team" description="Everyone who can sign in. People can work in every city."
        actions={<Pop label="+ Add person" title="Add a person" description="They sign in with this email and the temporary password." variant="default">
          <form action={invite} className="grid gap-3">{personForm()}<div className="flex justify-end"><Button variant="default">Create account</Button></div></form>
        </Pop>} />
      <OkBar>{sp.ok}</OkBar>
      <ErrorBar>{sp.error}</ErrorBar>

      <nav aria-label="Filter by role" className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {[["", "Everyone"], ...ROLES.map(([v, l]) => [v, l] as [string, string])].filter(([v]) => !v || count(v) > 0 || sp.role === v).map(([v, l]) => (
          <Link key={v || "all"} href={roleHref(v)} aria-current={(sp.role ?? "") === v ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors", (sp.role ?? "") === v ? "border-transparent bg-brand-gradient text-white shadow-sm" : "bg-white text-muted-foreground hover:text-foreground")}>
            {l}<span className={cn("rounded-full px-1.5 text-xs tabular-nums", (sp.role ?? "") === v ? "bg-white/25" : "bg-muted")}>{count(v)}</span>
          </Link>))}
      </nav>

      <Card flush>
        <div className="px-4 pt-3"><FilterBar>
          <FilterSearch name="q" value={sp.q ?? ""} placeholder="Search name or email" />
          <FilterSelect name="state" value={sp.state ?? ""} label="Status" options={[["", "Any status"], ["active", "Active"], ["inactive", "Deactivated"]]} />
          <ClearFilters names={["q", "state"]} />
        </FilterBar></div>
        {people.length === 0 ? <Empty title={everyone.length ? "No one matches these filters" : "No one here yet"}>{everyone.length ? "Try different words or clear the filters." : "Add the first person with the button above."}</Empty> : (
          <ul className="divide-y">
            {slicePage(people, pg).map((s) => { const id = String(s._id), me = id === user.id; return (
              <li key={id} className="flex items-center gap-3 px-4 py-3.5">
                <div className="flex shrink-0 gap-1.5">
                  <Pop label="View" title={String(s.name)} description={String(s.email)}>
                    <Details items={[["Role", roleName(String(s.role))], ["Can do", roleHelp(String(s.role))], ["Status", s.active ? "Active" : "Deactivated"], ["Added", s.createdAt instanceof Date ? s.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }) : "—"]]} />
                  </Pop>
                  <Pop label="Edit" title={`Edit ${String(s.name)}`}>
                    <div className="grid gap-5">
                      <form action={edit} className="grid gap-3">{personForm(s)}<div className="flex justify-end"><Button variant="default">Save changes</Button></div></form>
                      {!me && (
                        <form action={toggle} className="flex items-center justify-between gap-3 border-t pt-4"><input type="hidden" name="id" value={id} /><input type="hidden" name="active" value={s.active ? "0" : "1"} />
                          <p className="text-sm text-muted-foreground">{s.active ? "They can no longer sign in. Their history stays." : "They can sign in again."}</p>
                          <Button variant="outline">{s.active ? "Deactivate" : "Reactivate"}</Button></form>)}
                    </div>
                  </Pop>
                  {!me && (
                    <Pop label="Delete" title={`Delete ${String(s.name)}`} danger>
                      <form action={remove} className="grid gap-4"><input type="hidden" name="id" value={id} />
                        <p className="text-sm"><strong>Delete {String(s.name)}?</strong> This only works if they have no recorded activity. Otherwise deactivate them instead.</p>
                        <div className="flex justify-end"><Button variant="destructive">Yes, delete</Button></div></form>
                    </Pop>)}
                </div>
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold", s.active ? "bg-violet-100 text-brand-purple" : "bg-muted text-muted-foreground")}>{initials(String(s.name))}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 font-semibold"><span className="truncate">{String(s.name)}</span>{me && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">You</span>}</p>
                  <p className="truncate text-sm text-muted-foreground">{String(s.email)}</p>
                </div>
                <div className="hidden shrink-0 items-center gap-3 sm:flex">
                  <Tag tone={s.role === "SUPER_ADMIN" ? "purple" : "blue"}>{roleName(String(s.role))}</Tag>
                  <Tag tone={s.active ? "green" : "gray"}>{s.active ? "Active" : "Deactivated"}</Tag>
                </div>
              </li>); })}
          </ul>
        )}
        <Pager p={pg} noun="people" />
      </Card>
    </>
  );
}
