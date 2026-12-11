import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { getDb, listStaff, listAssignments, createStaff, setStaffActive, ValidationFailed, ForbiddenError, NotFoundError } from "@cv/db";
import { SHIFT_LABEL, categoryName, type ShiftId } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { cityName } from "@/lib/format";
import { Card, ErrorBar, OkBar, PageHead, Tag } from "@/components/kit";

const ROLES: [string, string][] = [
  ["RESEARCHER", "Researcher"], ["VERIFIER", "DVU / Verifier"], ["APPROVER", "Approver"], ["CITY_MANAGER", "City manager"], ["ANALYST", "Analyst"], ["SUPER_ADMIN", "Super admin"],
];
const roleName = (r: string) => ROLES.find((x) => x[0] === r)?.[1] ?? r;

async function invite(formData: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try {
    await createStaff(await getDb(), user, {
      email: String(formData.get("email") ?? ""), name: String(formData.get("name") ?? ""), role: String(formData.get("role") ?? ""),
      cityIds: String(formData.get("role")) === "SUPER_ADMIN" ? [] : ["AMR"], password: String(formData.get("password") ?? ""),
    });
    msg = "ok";
  } catch (e) {
    if (e instanceof ValidationFailed) msg = Object.values(e.fieldErrors).flat().join(". ");
    else if (e instanceof ForbiddenError) msg = e.message;
    else throw e;
  }
  redirect(`/city-vibe/team?${msg === "ok" ? "added=1" : `error=${encodeURIComponent(msg)}`}`);
}

async function toggle(formData: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await setStaffActive(await getDb(), user, String(formData.get("id")), formData.get("active") === "1"); }
  catch (e) {
    if (e instanceof ValidationFailed) msg = Object.values(e.fieldErrors).flat().join(". ");
    else if (e instanceof ForbiddenError || e instanceof NotFoundError) msg = e.message;
    else throw e;
  }
  redirect(`/city-vibe/team${msg ? `?error=${encodeURIComponent(msg)}` : ""}`);
}

export default async function Team({ searchParams }: { searchParams: Promise<{ error?: string; added?: string }> }) {
  const user = await requireUser();
  if (user.role !== "SUPER_ADMIN") redirect("/city-vibe");
  const { error, added } = await searchParams;
  const db = await getDb();
  const [staff, assignments] = await Promise.all([listStaff(db, user), listAssignments(db, user)]);
  const byStaff = new Map<string, string[]>();
  for (const a of assignments.filter((x) => x.active)) byStaff.set(a.staffId, [...(byStaff.get(a.staffId) ?? []), SHIFT_LABEL[a.shiftId as ShiftId]]);
  const names = new Map(staff.map((s) => [String(s._id), String(s.name)]));
  void ObjectId;

  return (
    <>
      <PageHead title="Team & assignments"
        actions={<Button asChild variant="default"><Link href="/city-vibe/monitoring#assign">+ Assign staff</Link></Button>} />
      <OkBar>{added ? "Account created. Share the password securely and ask them to keep it private." : undefined}</OkBar>
      <ErrorBar>{error}</ErrorBar>
      <Card title="Staff directory">
        <div className="tablewrap"><table>
          <thead><tr><th>Staff</th><th>Role</th><th>City scope</th><th>Shift</th><th>Status</th><th /></tr></thead>
          <tbody>{staff.map((s) => (
            <tr key={String(s._id)}>
              <td><strong>{String(s.name)}</strong><div className="tiny">{String(s.email)}</div></td><td>{roleName(String(s.role))}</td>
              <td>{(s.cityIds as string[]).length ? (s.cityIds as string[]).map(cityName).join(" / ") : "All assigned"}</td>
              <td>{[...new Set(byStaff.get(String(s._id)) ?? [])].join(", ") || "—"}</td>
              <td><Tag tone={s.active ? "green" : "gray"}>{s.active ? "Active" : "Deactivated"}</Tag></td>
              <td>{String(s._id) !== user.id && (
                <form action={toggle}><input type="hidden" name="id" value={String(s._id)} /><input type="hidden" name="active" value={s.active ? "0" : "1"} />
                  <Button variant={s.active ? "destructive" : "outline"} size="sm">{s.active ? "Deactivate" : "Reactivate"}</Button></form>)}</td>
            </tr>))}</tbody>
        </table></div>
      </Card>
      <div className="spacer" />
      <div className="grid split">
        <Card title="Assignment coverage">
          {assignments.length === 0 ? <p className="sub">No assignments yet. Use “Assign staff” to create one.</p> : (
            <div className="tablewrap"><table>
              <thead><tr><th>City</th><th>Category</th><th>Shift</th><th>Assigned to</th><th>Status</th></tr></thead>
              <tbody>{assignments.map((a) => (
                <tr key={String(a._id)}><td>{cityName(a.cityId)}</td><td>{categoryName(a.categoryCode)}</td><td>{SHIFT_LABEL[a.shiftId as ShiftId]}</td>
                  <td>{names.get(a.staffId) ?? "Unknown"}</td><td><Tag tone={a.active ? "green" : "gray"}>{a.active ? "Active" : "Off"}</Tag></td></tr>))}</tbody>
            </table></div>
          )}
        </Card>
        <Card title="Add a person">
          <form action={invite} style={{ display: "grid", gap: 14 }}>
            <label>Name<input name="name" required /></label>
            <label>Email<input name="email" type="email" required /></label>
            <label>Role<select name="role" defaultValue="RESEARCHER">{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><span className="hint">Staff are limited to Amritsar for now.</span></label>
            <label>Temporary password<input name="password" required minLength={10} autoComplete="off" /><span className="hint">At least 10 characters.</span></label>
            <Button variant="default">Create account</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
