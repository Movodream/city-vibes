import { Pop } from "@/components/pop";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { ObjectId } from "mongodb";
import { getDb, getBoard, listAssignments, createAssignment, setAssignmentActive, recordCheck, completeLog, ValidationFailed, ForbiddenError, NotFoundError } from "@cv/db";
import { CATALOG, categoryName, SHIFTS, SHIFT_LABEL, CHECK_RESULTS, RESULT_LABEL, type CheckResult, type ShiftId } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { TZ, cityName, hm } from "@/lib/format";
import { Card, Empty, ErrorBar, Kpi, PageHead, Tag, type TagTone } from "@/components/kit";
import { FilterDate, FilterSelect } from "@/components/filters";

const today = () => DateTime.now().setZone(TZ).toFormat("yyyy-LL-dd");
function fail(e: unknown): string {
  if (e instanceof ValidationFailed) return Object.values(e.fieldErrors).flat().join(". ");
  if (e instanceof ForbiddenError || e instanceof NotFoundError) return e.message;
  throw e;
}
const back = (msg?: string) => redirect(`/city-vibe/monitoring${msg ? `?error=${encodeURIComponent(msg)}` : ""}`);

async function check(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await recordCheck(await getDb(), user, String(fd.get("assignmentId")), today(), { sourceId: String(fd.get("sourceId")), result: String(fd.get("result")), notes: String(fd.get("notes") ?? "") }); }
  catch (e) { msg = fail(e); }
  back(msg);
}
async function complete(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await completeLog(await getDb(), user, String(fd.get("assignmentId")), today(), String(fd.get("reason") ?? "") || undefined); } catch (e) { msg = fail(e); }
  back(msg);
}
async function assign(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await createAssignment(await getDb(), user, { staffId: String(fd.get("staffId")), cityId: "AMR", categoryCode: String(fd.get("categoryCode")), shiftId: String(fd.get("shiftId")) }); } catch (e) { msg = fail(e); }
  back(msg);
}
async function toggle(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await setAssignmentActive(await getDb(), user, String(fd.get("id")), fd.get("active") === "1"); } catch (e) { msg = fail(e); }
  back(msg);
}

const RTAG: Record<CheckResult | "PENDING", TagTone> = { UPDATE_FOUND: "green", NO_RELEVANT_UPDATE: "green", SOURCE_UNAVAILABLE: "red", PENDING: "orange" };

export default async function Monitoring({ searchParams }: { searchParams: Promise<{ error?: string; date?: string; city?: string; result?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const manager = ["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);
  const isToday = !sp.date || sp.date === today();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today();
  const [board, allAssignments, staff] = await Promise.all([
    getBoard(db, user, date),
    manager ? listAssignments(db, user) : Promise.resolve([]),
    manager ? db.collection("users").find({ active: true, role: { $in: ["RESEARCHER", "VERIFIER"] } }).sort({ name: 1 }).toArray() : Promise.resolve([]),
  ]);
  const ids = [...new Set([...board.map((b) => b.assignment.staffId), ...allAssignments.map((a) => a.staffId)])].filter(ObjectId.isValid);
  const names = new Map((await db.collection("users").find({ _id: { $in: ids.map((i) => new ObjectId(i)) } }).toArray()).map((u) => [String(u._id), String(u.name)]));

  const lines = board.flatMap((b) => b.sources.map((s) => {
    const c = [...(b.log?.checks ?? [])].reverse().find((x) => x.sourceId === String(s._id));
    return { b, s, c, key: (c?.result ?? "PENDING") as CheckResult | "PENDING" };
  }));
  const shown = lines.filter((l) => (!sp.city || l.b.assignment.cityId === sp.city) && (!sp.result || l.key === sp.result));
  const ok = lines.filter((l) => l.key === "UPDATE_FOUND" || l.key === "NO_RELEVANT_UPDATE").length;
  const unavailable = lines.filter((l) => l.key === "SOURCE_UNAVAILABLE");
  const pending = lines.filter((l) => l.key === "PENDING").length;

  return (
    <>
      <PageHead title="Daily monitoring"
        actions={manager ? <Button asChild variant="default"><a href="#assign">+ Assign work</a></Button> : undefined} />
      <ErrorBar>{sp.error}</ErrorBar>
      <div className="grid kpis">
        <Kpi label="Assignments" value={board.length} icon="team" />
        <Kpi label="Completed" value={ok} icon="check" tone="green" />
        <Kpi label="Source unavailable" value={unavailable.length} icon="alert" tone="orange" />
        <Kpi label="Pending" value={pending} icon="clock" tone="purple" />
      </div>

      <Card title="Assignment register">
        <div className="filters">
          <FilterDate name="date" value={date} />
          <FilterSelect name="city" value={sp.city ?? ""} label="City" options={[["", "All cities"], ...[...new Set(board.map((b) => b.assignment.cityId))].map((c) => [c, cityName(c)] as [string, string])]} />
          <FilterSelect name="result" value={sp.result ?? ""} label="Result" options={[["", "All results"], ["PENDING", "Pending"], ...CHECK_RESULTS.map((r) => [r, RESULT_LABEL[r]] as [string, string])]} />
        </div>
        {board.length === 0 ? <Empty title="No shifts assigned">{manager ? "Assign a person to a city, category and shift below." : "Ask your city manager to assign you a shift."}</Empty>
          : lines.length === 0 ? <Empty title="No sources set up yet">Add the official sources for each category in Masters &amp; policies.</Empty> : (
          <div className="tablewrap"><table>
            <thead><tr><th>City</th><th>Category</th><th>Shift</th><th>Assigned to</th><th>Source</th><th>Result</th><th>Last check</th><th>Action</th></tr></thead>
            <tbody>{shown.map(({ b, s, c, key }) => (
              <tr key={`${b.assignment._id}-${s._id}`}>
                <td>{cityName(b.assignment.cityId)}</td><td>{categoryName(b.assignment.categoryCode)}</td><td>{SHIFT_LABEL[b.assignment.shiftId as ShiftId]}</td>
                <td>{names.get(b.assignment.staffId) ?? "Unassigned"}</td>
                <td>{s.name}{s.mandatory && <> <Tag tone="purple">Required</Tag></>}</td>
                <td><Tag tone={RTAG[key]}>{key === "PENDING" ? "Pending" : RESULT_LABEL[key]}</Tag></td><td>{c ? hm(c.checkedAt) : "—"}</td>
                <td>{isToday && !b.done ? (
                  <Pop label="Log check">
                    <form action={check} className="grid gap-3">
                      <input type="hidden" name="assignmentId" value={String(b.assignment._id)} /><input type="hidden" name="sourceId" value={String(s._id)} />
                      <label>Result<select name="result" defaultValue="NO_RELEVANT_UPDATE">{CHECK_RESULTS.map((r) => <option key={r} value={r}>{RESULT_LABEL[r]}</option>)}</select></label>
                      <label>Notes<input name="notes" placeholder="Optional" /></label><Button variant="default">Record check</Button>
                    </form></Pop>) : <span className="sub">{b.done ? "Log complete" : "—"}</span>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </Card>

      <div className="spacer" />
      <Card title="Shift handoff">
        {board.map((b) => (
          <div className="lineitem" key={String(b.assignment._id)}>
            <div><strong>{SHIFT_LABEL[b.assignment.shiftId as ShiftId]} · {categoryName(b.assignment.categoryCode)}</strong>
              <div className="tiny">{names.get(b.assignment.staffId) ?? "Unassigned"} · {b.done ? `Complete${b.log?.exceptionReason ? " with a reason" : ""}` : `${b.checked} of ${b.required} required sources checked`}</div></div>
            {b.done ? <Tag tone="green">Completed</Tag> : isToday ? (
              <form action={complete} className="row"><input type="hidden" name="assignmentId" value={String(b.assignment._id)} />
                <input name="reason" aria-label="Exception reason" placeholder="Reason, only if a required source can’t be checked" style={{ width: 300 }} />
                <Button variant="default" size="sm">Complete shift log</Button></form>) : <Tag tone="orange">Open</Tag>}
          </div>
        ))}
        {unavailable.map(({ b, s }) => (
          <div className="lineitem" key={`u-${b.assignment._id}-${s._id}`}>
            <div><strong>Source exception</strong><div className="tiny">{s.name} unavailable; escalate to the city manager.</div></div><Tag tone="red">Source unavailable</Tag>
          </div>
        ))}
        <div className="spacer" />
        <div className="notice">No mandatory content quota. A completed no-update check is recorded separately from an alert.</div>
      </Card>

      {manager && (
        <>
          <div className="spacer" />
          <div className="grid split" id="assign">
            <Card title={`Assignments (${allAssignments.length})`}>
              {allAssignments.length === 0 ? <p className="sub">No assignments yet.</p> : allAssignments.map((a) => (
                <div className="lineitem" key={String(a._id)}>
                  <div><strong>{names.get(a.staffId) ?? "Unknown"}</strong> {!a.active && <Tag>Off</Tag>}<div className="tiny">{SHIFT_LABEL[a.shiftId as ShiftId]} · {categoryName(a.categoryCode)}</div></div>
                  <form action={toggle}><input type="hidden" name="id" value={String(a._id)} /><input type="hidden" name="active" value={a.active ? "0" : "1"} />
                    <Button variant={a.active ? "destructive" : "outline"} size="sm">{a.active ? "Remove" : "Restore"}</Button></form>
                </div>))}
            </Card>
            <Card title="Assign work">
              <form action={assign} style={{ display: "grid", gap: 14 }}>
                <label>Person<select name="staffId" required><option value="">Choose…</option>{staff.map((s) => <option key={String(s._id)} value={String(s._id)}>{String(s.name)}</option>)}</select></label>
                <label>Category<select name="categoryCode">{CATALOG.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
                <label>Shift<select name="shiftId">{SHIFTS.map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}</select></label>
                <Button variant="default">Assign</Button>
              </form>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
