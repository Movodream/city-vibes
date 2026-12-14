import { Pop } from "@/components/pop";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { ObjectId } from "mongodb";
import { getDb, getCities, updateAssignment, deleteAssignment, getBoard, listAssignments, createAssignment, setAssignmentActive, recordCheck, completeLog, ValidationFailed, ForbiddenError, NotFoundError } from "@cv/db";
import { categoryName, SHIFTS, SHIFT_LABEL, CHECK_RESULTS, RESULT_LABEL, type CheckResult, type ShiftId } from "@cv/domain";
import { requireUser } from "@/lib/session";
import { loadCategories } from "@/lib/categories";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import { TZ, cityName, hm } from "@/lib/format";
import { Card, Details, Empty, ErrorBar, Field, FilterBar, Kpi, PageHead, Tag, type TagTone } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
  try { await createAssignment(await getDb(), user, { staffId: String(fd.get("staffId")), cityName: String(fd.get("cityName")), categoryCode: String(fd.get("categoryCode")), shiftId: String(fd.get("shiftId")) }); } catch (e) { msg = fail(e); }
  back(msg);
}
async function editAssignment(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await updateAssignment(await getDb(), user, String(fd.get("id")), { cityName: String(fd.get("cityName")), categoryCode: String(fd.get("categoryCode")), shiftId: String(fd.get("shiftId")) }); } catch (e) { msg = fail(e); }
  back(msg);
}
async function removeAssignment(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await deleteAssignment(await getDb(), user, String(fd.get("id"))); } catch (e) { msg = fail(e); }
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

export default async function Monitoring({ searchParams }: { searchParams: Promise<{ error?: string; date?: string; city?: string; result?: string; page?: string; size?: string; apage?: string; asize?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const manager = ["CITY_MANAGER", "SUPER_ADMIN"].includes(user.role);
  const isToday = !sp.date || sp.date === today();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today();
  const categories = await loadCategories(await getDb());
  const [board, allAssignments, staff, allCities] = await Promise.all([
    getBoard(db, user, date),
    manager ? listAssignments(db, user) : Promise.resolve([]),
    manager ? db.collection("users").find({ active: true, role: { $in: ["RESEARCHER", "VERIFIER"] } }).sort({ name: 1 }).toArray() : Promise.resolve([]),
    getCities(db),
  ]);
  const myCities = allCities.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code));
  const ids = [...new Set([...board.map((b) => b.assignment.staffId), ...allAssignments.map((a) => a.staffId)])].filter(ObjectId.isValid);
  const names = new Map((await db.collection("users").find({ _id: { $in: ids.map((i) => new ObjectId(i)) } }).toArray()).map((u) => [String(u._id), String(u.name)]));

  const lines = board.flatMap((b) => b.sources.map((s) => {
    const c = [...(b.log?.checks ?? [])].reverse().find((x) => x.sourceId === String(s._id));
    return { b, s, c, key: (c?.result ?? "PENDING") as CheckResult | "PENDING" };
  }));
  const shown = lines.filter((l) => (!sp.city || l.b.assignment.cityName === sp.city) && (!sp.result || l.key === sp.result));
  const pg = paging(sp, shown.length);
  const apg = paging(sp, allAssignments.length, "a");
  const ok = lines.filter((l) => l.key === "UPDATE_FOUND" || l.key === "NO_RELEVANT_UPDATE").length;
  const unavailable = lines.filter((l) => l.key === "SOURCE_UNAVAILABLE");
  const pending = lines.filter((l) => l.key === "PENDING").length;

  const li = "flex flex-wrap items-center justify-between gap-3 border-b py-2.5 last:border-b-0";
  return (
    <>
      <PageHead title="Daily checks" description="Each shift checks the official sources for its category and logs the result."
        actions={manager ? <Button asChild variant="default"><a href="#assign">+ Assign work</a></Button> : undefined} />
      <ErrorBar>{sp.error}</ErrorBar>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Assignments" value={board.length} icon="team" />
        <Kpi label="Completed" value={ok} icon="check" tone="green" />
        <Kpi label="Source unavailable" value={unavailable.length} icon="alert" tone="orange" />
        <Kpi label="Still to do" value={pending} icon="clock" tone="purple" />
      </div>

      <Card flush>
        <div className="px-3 pt-3"><FilterBar>
          <FilterDate name="date" value={date} />
          <FilterSelect name="city" value={sp.city ?? ""} label="City" options={[["", "All cities"], ...[...new Set(board.map((b) => b.assignment.cityName))].map((c) => [c, cityName(c)] as [string, string])]} />
          <FilterSelect name="result" value={sp.result ?? ""} label="Result" options={[["", "All results"], ["PENDING", "Still to do"], ...CHECK_RESULTS.map((r) => [r, RESULT_LABEL[r]] as [string, string])]} />
        </FilterBar></div>
        {board.length === 0 ? <Empty title="No shifts assigned">{manager ? "Assign a person to a city, category and shift below." : "Ask your city manager to assign you a shift."}</Empty>
          : lines.length === 0 ? <Empty title="No sources set up yet">Add the official source for each category in Settings.</Empty> : (
          <Table>
            <TableHeader><TableRow><TableHead className="w-px" /><TableHead className="hidden lg:table-cell">City</TableHead><TableHead className="hidden md:table-cell">Category</TableHead><TableHead>Shift</TableHead><TableHead className="hidden lg:table-cell">Assigned to</TableHead><TableHead>Source</TableHead><TableHead>Result</TableHead><TableHead className="hidden md:table-cell">Last check</TableHead></TableRow></TableHeader>
            <TableBody>{slicePage(shown, pg).map(({ b, s, c, key }) => (
              <TableRow key={`${b.assignment._id}-${s._id}`}>
                <TableCell>{isToday && !b.done ? (
                  <Pop label="Log check" title="Log a check" description={`${s.name} · ${cityName(b.assignment.cityName)}`} variant="default">
                    <form action={check} className="grid gap-3">
                      <input type="hidden" name="assignmentId" value={String(b.assignment._id)} /><input type="hidden" name="sourceId" value={String(s._id)} />
                      <Field label="What did you find?"><NativeSelect name="result" defaultValue="NO_RELEVANT_UPDATE">{CHECK_RESULTS.map((r) => <option key={r} value={r}>{RESULT_LABEL[r]}</option>)}</NativeSelect></Field>
                      <Field label="Notes (optional)"><Input name="notes" /></Field><Button variant="default">Save check</Button>
                    </form></Pop>) : <span className="text-xs text-muted-foreground">{b.done ? "Log complete" : "—"}</span>}</TableCell>
                <TableCell className="hidden lg:table-cell">{cityName(b.assignment.cityName)}</TableCell><TableCell className="hidden md:table-cell">{categoryName(b.assignment.categoryCode)}</TableCell><TableCell>{SHIFT_LABEL[b.assignment.shiftId as ShiftId]}</TableCell>
                <TableCell className="hidden lg:table-cell">{names.get(b.assignment.staffId) ?? "Unassigned"}</TableCell>
                <TableCell>{s.name}{s.mandatory && <> <Tag tone="purple">Required</Tag></>}</TableCell>
                <TableCell><Tag tone={RTAG[key]}>{key === "PENDING" ? "Still to do" : RESULT_LABEL[key]}</Tag></TableCell><TableCell className="hidden md:table-cell">{c ? hm(c.checkedAt) : "—"}</TableCell>
                
              </TableRow>))}</TableBody>
          </Table>
        )}
        <Pager p={pg} noun="checks" />
      </Card>

      <Card title="Finish a shift" description="Close the log once every required source is checked. If one can’t be checked, give the reason." className="mt-4">
        {board.length === 0 && <p className="text-sm text-muted-foreground">No shifts to finish.</p>}
        {board.map((b) => (
          <div className={li} key={String(b.assignment._id)}>
            <div><strong>{SHIFT_LABEL[b.assignment.shiftId as ShiftId]} · {categoryName(b.assignment.categoryCode)}</strong>
              <div className="text-xs text-muted-foreground">{names.get(b.assignment.staffId) ?? "Unassigned"} · {b.done ? `Complete${b.log?.exceptionReason ? " with a reason" : ""}` : `${b.checked} of ${b.required} required sources checked`}</div></div>
            {b.done ? <Tag tone="green">Completed</Tag> : isToday ? (
              <form action={complete} className="flex flex-wrap items-center gap-2"><input type="hidden" name="assignmentId" value={String(b.assignment._id)} />
                <Input name="reason" aria-label="Reason" placeholder="Reason, only if a source can’t be checked" className="w-72 max-w-full" />
                <Button variant="default" size="sm">Finish shift</Button></form>) : <Tag tone="orange">Open</Tag>}
          </div>
        ))}
        {unavailable.map(({ b, s }) => (
          <div className={li} key={`u-${b.assignment._id}-${s._id}`}>
            <div><strong>Source down</strong><div className="text-xs text-muted-foreground">{s.name} could not be reached. Tell the city manager.</div></div><Tag tone="red">Unavailable</Tag>
          </div>
        ))}
      </Card>

      {manager && (
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)]" id="assign">
          <Card title={`Assignments (${allAssignments.length})`}>
            {allAssignments.length === 0 ? <p className="text-sm text-muted-foreground">No one is assigned yet. Use the form to add the first assignment.</p> : slicePage(allAssignments, apg).map((a) => (
              <div className={li} key={String(a._id)}>
                <div className="flex gap-1.5">
                  <form action={toggle}><input type="hidden" name="id" value={String(a._id)} /><input type="hidden" name="active" value={a.active ? "0" : "1"} />
                    <Button variant="outline" size="sm">{a.active ? "Pause" : "Restore"}</Button></form>
                  <Pop label="View" title={names.get(a.staffId) ?? "Assignment"} description="Assignment details"><Details items={[["Person", names.get(a.staffId) ?? "Unknown"], ["City", cityName(a.cityName)], ["Category", categoryName(a.categoryCode)], ["Shift", SHIFT_LABEL[a.shiftId as ShiftId]], ["Status", a.active ? "Active" : "Paused"]]} /></Pop>
                  <Pop label="Edit" title="Edit assignment"><form action={editAssignment} className="grid gap-3"><input type="hidden" name="id" value={String(a._id)} />
                    <Field label="City"><NativeSelect name="cityName" defaultValue={a.cityName}>{myCities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
                    <Field label="Category"><NativeSelect name="categoryCode" defaultValue={a.categoryCode}>{categories.filter((c) => c.active || c.code === a.categoryCode).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
                    <Field label="Shift"><NativeSelect name="shiftId" defaultValue={a.shiftId}>{SHIFTS.map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}</NativeSelect></Field>
                    <Button variant="default">Save changes</Button></form></Pop>
                  <Pop label="Delete" title="Delete assignment" danger><form action={removeAssignment} className="grid gap-3"><input type="hidden" name="id" value={String(a._id)} />
                    <p className="text-sm"><strong>Delete this assignment?</strong> If checks were already logged, pause it instead.</p><Button variant="destructive">Yes, delete</Button></form></Pop>
                </div>
                <div><strong>{names.get(a.staffId) ?? "Unknown"}</strong> {!a.active && <Tag>Off</Tag>}<div className="text-xs text-muted-foreground">{SHIFT_LABEL[a.shiftId as ShiftId]} · {categoryName(a.categoryCode)}</div></div>
              </div>))}
            <div className="-mx-4 -mb-4 mt-3 overflow-hidden rounded-b-xl"><Pager p={apg} keyPrefix="a" noun="assignments" /></div>
          </Card>
          <Card title="Assign work">
            <form action={assign} className="grid gap-3">
              <Field label="Person"><NativeSelect name="staffId" required><option value="">Choose…</option>{staff.map((s) => <option key={String(s._id)} value={String(s._id)}>{String(s.name)}</option>)}</NativeSelect></Field>
              <Field label="City"><NativeSelect name="cityName">{myCities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
              <Field label="Category"><NativeSelect name="categoryCode">{categories.filter((c) => c.active).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
              <Field label="Shift"><NativeSelect name="shiftId">{SHIFTS.map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}</NativeSelect></Field>
              <Button variant="default">Assign</Button>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
