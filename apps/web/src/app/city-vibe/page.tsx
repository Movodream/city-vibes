import { Button } from "@/components/ui/button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";
import { getDb, getCities, getSettings, listInbox, listFeedSources, listControls, createControl, liftControl, ValidationFailed, ForbiddenError, NotFoundError, type ControlScope } from "@cv/db";
import { categoryName } from "@cv/domain";
import { loadCategories } from "@/lib/categories";
import { requireUser } from "@/lib/session";
import { loadAlertRows, ago, type AlertRow } from "@/lib/alerts";
import { TZ, cityName, hm } from "@/lib/format";
import { LuTimerReset, LuHourglass, LuShieldAlert, LuCalendarRange, LuPlus, LuCircleCheck, LuRadio, LuInbox, LuChevronRight, LuFilePen, LuScanSearch, LuBadgeCheck, LuCalendarClock } from "react-icons/lu";
import { Card, ErrorBar, Tag, Field, FieldGrid } from "@/components/kit";
import { Pop } from "@/components/pop";
import { FilterSelect } from "@/components/filters";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/native-select";

const dueAt = (r: AlertRow) => (r.shown.reviewDueAt ? new Date(r.shown.reviewDueAt) : null);
const SCOPES: [ControlScope, string][] = [["CITY", "Whole city"], ["CATEGORY", "One category"], ["GLOBAL", "Everything, every city"]];

const fail = (e: unknown) => {
  if (e instanceof ValidationFailed) return Object.values(e.fieldErrors).flat().join(". ");
  if (e instanceof ForbiddenError || e instanceof NotFoundError) return e.message;
  throw e;
};

async function withdraw(fd: FormData) {
  "use server";
  const user = await requireUser();
  const scope = String(fd.get("scope")) as ControlScope;
  let msg = "";
  try {
    await createControl(await getDb(), { id: user.id, role: user.role, cityNames: user.cityNames, name: user.name }, {
      scope, cityName: String(fd.get("cityName") ?? "") || undefined, categoryCode: String(fd.get("categoryCode") ?? "") || undefined, reason: String(fd.get("reason") ?? ""),
    });
  } catch (e) { msg = fail(e); }
  redirect(msg ? `/city-vibe?error=${encodeURIComponent(msg)}` : "/city-vibe");
}

async function lift(fd: FormData) {
  "use server";
  const user = await requireUser();
  let msg = "";
  try { await liftControl(await getDb(), { id: user.id, role: user.role, cityNames: user.cityNames, name: user.name }, String(fd.get("id")), String(fd.get("reason") ?? "")); } catch (e) { msg = fail(e); }
  redirect(msg ? `/city-vibe?error=${encodeURIComponent(msg)}` : "/city-vibe");
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export default async function Overview({ searchParams }: { searchParams: Promise<{ city?: string; error?: string }> }) {
  const { city = "", error } = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const [all, hb, controls, allCities, categories, settings, found, feeds, addedWeek, approvedWeek] = await Promise.all([
    loadAlertRows(db, user, now, 1000, { cityName: city || undefined, open: true }),
    db.collection<{ _id: string; at: Date }>("worker_heartbeat").findOne({ _id: "main" }),
    listControls(db, 20),
    getCities(db),
    loadCategories(db),
    getSettings(db),
    listInbox(db, { id: user.id, role: user.role, cityNames: user.cityNames }, { state: "NEW", limit: 40 }),
    listFeedSources(db),
    db.collection("city_vibe_items").countDocuments({ createdAt: { $gte: weekAgo }, ...(city ? { cityName: city } : {}) }),
    city
      ? db.collection("audit_logs").aggregate([{ $match: { action: "approve", createdAt: { $gte: weekAgo } } }, { $lookup: { from: "city_vibe_items", localField: "itemId", foreignField: "_id", as: "i" } }, { $match: { "i.cityName": city } }, { $count: "n" }]).toArray().then((r) => Number(r[0]?.n ?? 0))
      : db.collection("audit_logs").countDocuments({ action: "approve", createdAt: { $gte: weekAgo } }),
  ]);
  const myCities = allCities.filter((c) => user.role === "SUPER_ADMIN" || user.cityNames.length === 0 || user.cityNames.includes(c.code));
  const picked = myCities.find((c) => c.code === city);
  const scoped = all.filter((r) => !picked || r.item.cityName === picked.code);
  const open = scoped.filter((r) => r.status.group !== "other");
  const live = scoped.filter((r) => r.status.group === "live");
  const soon = open.filter((r) => { const d = dueAt(r); return d && d > now && d.getTime() - now.getTime() <= settings.dueSoonMinutes * 60_000; });
  const stale = scoped.filter((r) => r.status.key === "stale");

  const reviewWork = user.role === "RESEARCHER" ? [] : scoped.filter((r) => r.status.group === "verify" || r.status.group === "approve").map((r) => ({ r, tag: r.status.group === "verify" ? ["Verify", "blue"] : ["Approve", "purple"] }) as const);
  const attention = [
    ...scoped.filter((r) => r.status.group === "attention").map((r) => ({ r, tag: r.status.key === "failed" ? ["Failed", "red"] : ["Needs action", "red"] }) as const),
    ...soon.map((r) => ({ r, tag: ["Due soon", "orange"] }) as const),
    ...stale.map((r) => ({ r, tag: ["Re-verify", "orange"] }) as const),
    ...reviewWork,
  ].filter((x, i, a) => a.findIndex((y) => y.r.item.publicId === x.r.item.publicId) === i);
  // The same warning can arrive more than once: show it once with a count.
  const groupKey = (r: AlertRow) => `${r.item.cityName}|${r.status.key}|${String(r.shown.title ?? "")}`;
  const needs = attention.filter((x, i, a) => a.findIndex((y) => groupKey(y.r) === groupKey(x.r)).valueOf() === i).map((x) => ({ ...x, n: attention.filter((y) => groupKey(y.r) === groupKey(x.r)).length }));

  const workerAge = hb ? Math.round((now.getTime() - hb.at.getTime()) / 1000) : null;
  const workerOk = workerAge !== null && workerAge < 120;
  const active = controls.filter((c) => !c.liftedAt);
  const canControl = user.role === "SUPER_ADMIN" || user.role === "CITY_MANAGER";
  const canCreate = ["RESEARCHER", "SUPER_ADMIN"].includes(user.role);
  const label = (c: (typeof controls)[number]) => c.scope === "GLOBAL" ? "Everything, every city" : c.scope === "CITY" ? `All of ${cityName(c.cityName!)}` : `${categoryName(c.categoryCode!)}${c.cityName ? ` in ${cityName(c.cityName)}` : ", every city"}`;

  const endOf = (r: AlertRow) => { const w = r.shown.windows ?? []; return w.length ? new Date(Math.max(...w.map((x) => new Date(x.end).getTime()))) : null; };
  const liveNow = live.map((r) => ({ r, end: endOf(r) })).sort((x, y) => (x.end?.getTime() ?? Infinity) - (y.end?.getTime() ?? Infinity));
  const feedsOn = feeds.filter((s) => s.active && (!picked || s.cityNames.length === 0 || s.cityNames.includes(picked.code)));
  const feedsDown = feedsOn.filter((s) => s.fetchStatus === "FAILED");
  const H = 3_600_000;
  const verifiedUntilOf = (r: AlertRow) => (r.item.liveControl.verifiedUntil ? new Date(r.item.liveControl.verifiedUntil) : null);
  const startOf = (r: AlertRow) => { const w = r.shown.windows ?? []; return w.length ? new Date(Math.min(...w.map((x) => new Date(x.start).getTime()))) : null; };
  const openEnded = (a: Date | null, b: Date | null) => !a || !b || b.getTime() - a.getTime() > 300 * 86_400_000; // "no end" is stored as start + 1 year
  const endingSoon = liveNow.filter(({ end, r }) => end && !openEnded(startOf(r), end) && end.getTime() > now.getTime() && end.getTime() - now.getTime() <= 6 * H);
  const recheck = live.filter((r) => { const v = verifiedUntilOf(r); return v && v.getTime() - now.getTime() <= 2 * H; }).sort((a, b) => (verifiedUntilOf(a)?.getTime() ?? 0) - (verifiedUntilOf(b)?.getTime() ?? 0));
  const waiting = scoped.filter((r) => r.status.group === "verify" || r.status.group === "approve").sort((a, b) => a.item.updatedAt.getTime() - b.item.updatedAt.getTime());
  const byCat = Object.entries(live.reduce<Record<string, number>>((m, r) => { m[r.item.categoryCode] = (m[r.item.categoryCode] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const left = (d: Date) => { const m = Math.max(0, Math.round((d.getTime() - now.getTime()) / 60000)); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.round(m / 1440)} days`; };
  const SEG = ["bg-brand-blue", "bg-brand-purple", "bg-brand-pink", "bg-emerald-500", "bg-amber-500", "bg-sky-400", "bg-rose-400", "bg-slate-400"];
  const newFound = found.rows.filter((r) => !picked || r.cityName === picked.code);
  const coverage = (picked ? [picked] : myCities).map((c) => ({ code: c.code, name: c.name, n: live.filter((r) => r.item.cityName === c.code).length })).sort((x, y) => y.n - x.n || x.name.localeCompare(y.name));
  const pipeline: [string, number, string, string, React.ElementType][] = [
    ["Drafts", scoped.filter((r) => r.status.key === "draft").length, "/city-vibe/items", "bg-slate-100 text-slate-600", LuFilePen],
    ["Waiting for verification", scoped.filter((r) => r.status.key === "verify").length, "/city-vibe/review", "bg-sky-100 text-sky-700", LuScanSearch],
    ["Ready to approve", scoped.filter((r) => r.status.key === "ready").length, "/city-vibe/review", "bg-violet-100 text-violet-700", LuBadgeCheck],
    ["Scheduled", scoped.filter((r) => r.status.group === "scheduled").length, "/city-vibe/items", "bg-pink-100 text-pink-700", LuCalendarClock],
    ["Live now", live.length, "/city-vibe/items", "bg-emerald-100 text-emerald-700", LuRadio],
  ];
  const until = (d: Date | null) => !d ? "" : DateTime.fromJSDate(d).setZone(TZ).toFormat(DateTime.fromJSDate(d).hasSame(DateTime.fromJSDate(now), "day") ? "'today' h:mm a" : "d LLL, h:mm a");

  const hour = DateTime.now().setZone(TZ).hour;
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const withdrawForm = (
    <form action={withdraw}>
      <FieldGrid>
        <Field label="What to withdraw"><NativeSelect name="scope" defaultValue="CITY">{SCOPES.filter(([s]) => user.role === "SUPER_ADMIN" || s === "CITY").map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>
        <Field label="City"><NativeSelect name="cityName" defaultValue={city || (user.cityNames.length === 1 ? user.cityNames[0] : "")}><option value="">Choose a city…</option>{myCities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
        {user.role === "SUPER_ADMIN" && <Field label="Category (only for “One category”)"><NativeSelect name="categoryCode" defaultValue="">{[["", "—"] as [string, string], ...categories.filter((c) => c.active).map((c) => [c.code, c.name] as [string, string])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Field>}
        <Field label="Reason (saved on record)" full><Input name="reason" required minLength={5} placeholder="Why is this being withdrawn?" /></Field>
        <div className="flex justify-end sm:col-span-2"><Button variant="destructive">Withdraw from app now</Button></div>
      </FieldGrid>
    </form>
  );

  return (
    <div className="grid gap-5">
      <ErrorBar>{error}</ErrorBar>
      {active.length > 0 && (
        <Alert variant="destructive" className="border-rose-300 bg-rose-50">
          <AlertDescription className="block text-rose-800">
            <p className="mb-2"><strong>Content is being withdrawn from the customer app.</strong></p>
            {active.map((c) => (
              <div key={String(c._id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-rose-200 py-2 first:border-t-0">
                <span className="min-w-0 text-sm"><strong>{label(c)}</strong> · {c.reason} <span className="text-rose-700/80">({c.createdByName}, {hm(c.createdAt)})</span></span>
                {canControl && <Pop label="Lift" title="Lift this withdrawal?" description={label(c)} variant="outline">
                  <form action={lift} className="grid gap-3"><input type="hidden" name="id" value={String(c._id)} /><Field label="Reason to lift"><Input name="reason" required minLength={5} placeholder="Why is it safe to show again?" /></Field><div className="flex justify-end"><Button variant="default">Lift withdrawal</Button></div></form>
                </Pop>}
              </div>))}
          </AlertDescription>
        </Alert>
      )}
      {!workerOk && (
        <Alert className="border-amber-200 bg-amber-50">
          <AlertDescription className="block text-amber-900">
            <p><strong>Automatic updates are paused.</strong> Scheduled city vibes will not go live or expire until the background worker is started. Official warnings are still checked while people use this app.
              {user.role === "SUPER_ADMIN" ? <> On the server, run <code className="rounded bg-amber-100 px-1">npm run worker</code>.</> : " Ask your administrator to start it."}</p>
          </AlertDescription>
        </Alert>
      )}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-muted-foreground">{DateTime.now().setZone(TZ).toFormat("cccc, d LLLL")}</p>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{greeting}, {firstName(user.name)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{live.length ? <><b className="text-emerald-700">{plural(live.length, "city vibe")} live</b>{needs.length ? ", " : "."}</> : "Nothing is live right now"}{needs.length ? <>{live.length ? "" : ", "}<b className="text-foreground">{plural(attention.length, "city vibe")} need{attention.length === 1 ? "s" : ""} you</b>.</> : live.length ? "" : "."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <FilterSelect name="city" value={city} label="City" options={[["", "All cities"], ...myCities.map((c) => [c.code, c.name] as [string, string])]} />
          {canCreate && <Button asChild variant="default"><Link href="/city-vibe/items/new"><LuPlus /> New city vibe</Link></Button>}
          {canControl && <Pop label="Emergency stop" title="Withdraw content from the app" description="Hides it from customers immediately. Every action is recorded with its reason." danger triggerSize="default">{withdrawForm}</Pop>}
        </div>
      </header>

      <section aria-label="Where city vibes stand" className="overflow-hidden rounded-2xl border bg-white shadow-[0_12px_40px_-24px_rgba(124,92,255,.35)]">
        <div className="flex items-baseline justify-between gap-3 px-5 pt-4"><h2 className="text-base font-bold">Where city vibes stand</h2><p className="text-xs text-muted-foreground">{picked ? picked.name : "All your cities"} · first draft to live</p></div>
        <ol className="mt-3 grid grid-cols-2 sm:grid-cols-5">
          {pipeline.map(([label, n, href, tint, Ico], i) => (
            <li key={label} className={cn("relative border-t sm:border-l first:sm:border-l-0 [&:nth-child(2n)]:border-l sm:[&:nth-child(2n)]:border-l", i === 4 && "col-span-2 sm:col-span-1 border-l-0 sm:border-l", i === 4 && n > 0 && "bg-gradient-to-br from-emerald-50 to-white")}>
              <Link href={city && href.endsWith("items") ? `${href}?city=${city}` : href} className="group flex items-center gap-3.5 p-4 transition-colors hover:bg-muted/40 sm:p-5">
                <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl [&_svg]:size-5", tint)}><Ico /></span>
                <span className="min-w-0"><span className="block text-3xl font-extrabold leading-none tabular-nums tracking-tight">{n}</span><span className="mt-1 block text-xs font-semibold leading-tight text-muted-foreground">{label}</span></span>
              </Link>
              {i < 4 && <LuChevronRight aria-hidden className="absolute -right-2.5 top-1/2 z-10 hidden size-5 -translate-y-1/2 rounded-full border bg-white p-0.5 text-muted-foreground sm:block" />}
            </li>))}
        </ol>
      </section>

      <section aria-label="Validity and activity" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([
          ["Ending within 6 h", String(endingSoon.length), endingSoon[0] ? `Next: ${String(endingSoon[0].r.shown.title ?? "Untitled")} in ${left(endingSoon[0].end!)}` : "Nothing is about to end", LuTimerReset, endingSoon.length ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500", "/city-vibe/items"],
          ["Checks running out", String(recheck.length), recheck[0] ? (verifiedUntilOf(recheck[0])! <= now ? "Already expired. Re-verify now" : `Soonest in ${left(verifiedUntilOf(recheck[0])!)}`) : "Every live check is valid for 2 h+", LuShieldAlert, recheck.length ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700", "/city-vibe/review"],
          ["Longest waiting", waiting[0] ? ago(waiting[0].item.updatedAt, now).replace(" ago", "") : "None", waiting[0] ? `${String(waiting[0].shown.title ?? "Untitled")} · ${waiting[0].status.group === "verify" ? "to verify" : "to approve"}` : "Nothing is waiting for review", LuHourglass, waiting[0] ? "bg-sky-100 text-sky-700" : "bg-emerald-100 text-emerald-700", "/city-vibe/review"],
          ["Last 7 days", `${addedWeek} added`, `${approvedWeek} approved to go live`, LuCalendarRange, "bg-violet-100 text-violet-700", "/city-vibe/history"],
        ] as [string, string, string, React.ElementType, string, string][]).map(([label, value, sub, Ico, tint, href]) => (
          <Link key={label} href={href} className="flex items-start gap-3 rounded-2xl border bg-white p-4 transition-shadow hover:shadow-md">
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-5", tint)}><Ico /></span>
            <span className="min-w-0"><span className="block text-xs font-semibold text-muted-foreground">{label}</span><span className="mt-0.5 block text-xl font-extrabold leading-tight tabular-nums">{value}</span><span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{sub}</span></span>
          </Link>))}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-stretch gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="h-full" title="Live now" description={live.length ? `${plural(live.length, "city vibe")} live in ${plural(coverage.filter((c) => c.n > 0).length, "city", "cities")} of ${coverage.length}` : "Nothing is live right now"}
          action={canCreate ? <Button asChild variant="outline" size="sm"><Link href="/city-vibe/items/new"><LuPlus /> New</Link></Button> : undefined}>
          <div>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Coverage by city</p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {coverage.map((c) => (
                <li key={c.code}>
                  <Link href={`/city-vibe/items?city=${encodeURIComponent(c.code)}`} className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition-colors hover:border-brand-purple/40 hover:bg-muted/40", c.n === 0 && "text-muted-foreground")}>
                    <span className="flex min-w-0 items-center gap-2"><span aria-hidden className={cn("size-2 shrink-0 rounded-full", c.n > 0 ? "bg-emerald-500" : "bg-slate-300")} /><span className="truncate font-medium">{c.name}</span></span>
                    <span className={cn("tabular-nums text-xs font-bold", c.n > 0 ? "text-emerald-700" : "text-muted-foreground")}>{c.n}</span>
                  </Link>
                </li>))}
            </ul>
          </div>
          {byCat.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">Live by category</p>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Live city vibes by category">{byCat.map(([c, n], i) => <span key={c} className={SEG[i % SEG.length]} style={{ width: `${(n / live.length) * 100}%` }} title={`${categoryName(c)}: ${n}`} />)}</div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{byCat.map(([c, n], i) => <li key={c} className="inline-flex items-center gap-1.5"><span aria-hidden className={cn("size-2 rounded-full", SEG[i % SEG.length])} />{categoryName(c)} <b className="text-foreground">{n}</b></li>)}</ul>
            </div>
          )}
          {liveNow.length === 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 p-4">
              <p className="text-sm text-muted-foreground">No city vibes are live{picked ? ` in ${picked.name}` : ""}. Approved ones appear here while they run.</p>
              <Button asChild variant="outline" size="sm"><Link href="/city-vibe/review">Open review queue</Link></Button>
            </div>
          ) : (
            <div className="mt-4">
              <p className="mb-1 text-xs font-semibold text-muted-foreground">Ending soonest first</p>
              {liveNow.slice(0, 6).map(({ r, end }) => {
                const st = startOf(r), open = openEnded(st, end), v = verifiedUntilOf(r);
                const total = !open && st && end ? end.getTime() - st.getTime() : 0, used = total ? Math.min(1, Math.max(0, (now.getTime() - st!.getTime()) / total)) : 0;
                const hot = !open && end ? end.getTime() - now.getTime() <= 2 * H : false, vWarn = v ? v.getTime() - now.getTime() <= 2 * H : false;
                return (
                  <Link key={r.item.publicId} href={`/city-vibe/items/${r.item._id}`} className="-mx-2 block rounded-xl border-b px-2 py-3 transition-colors last:border-b-0 hover:bg-muted/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0"><p className="truncate font-semibold">{String(r.shown.title ?? "Untitled")}</p><p className="text-xs text-muted-foreground">{cityName(r.item.cityName)} · {categoryName(r.item.categoryCode)}</p></div>
                      <span className={cn("shrink-0 text-right text-xs", hot ? "font-semibold text-amber-700" : "text-muted-foreground")}>{open ? "No end set" : end ? <>{left(end)} left</> : ""}</span>
                    </div>
                    {!open && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Time used" aria-valuenow={Math.round(used * 100)} aria-valuemin={0} aria-valuemax={100}><div className={cn("h-full rounded-full", hot ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${Math.round(used * 100)}%` }} /></div>}
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 text-[11px] text-muted-foreground">
                      <span>{end && !open ? `Ends ${until(end)}` : "Runs until someone resolves it"}</span>
                      {v && <span className={cn(vWarn && "font-semibold text-rose-700")}>{v <= now ? "Check expired" : `Check valid until ${until(v)}`}</span>}
                    </div>
                  </Link>);
              })}
              {liveNow.length > 6 && <p className="pt-3 text-sm"><Link href="/city-vibe/items" className="font-semibold text-sky-700 hover:underline">See all {liveNow.length} live city vibes</Link></p>}
            </div>
          )}
        </Card>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
          <Card title="Needs you" description={attention.length ? `${plural(attention.length, "city vibe")} waiting` : undefined} action={<Button asChild variant="outline" size="sm"><Link href="/city-vibe/review">Review queue</Link></Button>}>
            {needs.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-emerald-900"><LuCircleCheck className="size-6 shrink-0" /><div><p className="font-semibold">All clear</p><p className="text-sm">Nothing is overdue, failed or waiting for you.</p></div></div>
            ) : needs.slice(0, 5).map(({ r, tag, n }) => (
              <Link key={r.item.publicId} href={`/city-vibe/items/${r.item._id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-xl border-b px-2 py-3 transition-colors last:border-b-0 hover:bg-muted/50">
                <div className="min-w-0"><p className="flex items-center gap-1.5 font-semibold"><span className="truncate">{String(r.shown.title ?? "Untitled draft")}</span>{n > 1 && <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">×{n}</span>}</p><p className="text-xs text-muted-foreground">{cityName(r.item.cityName)} · {r.status.label}{dueAt(r) ? ` · check by ${hm(dueAt(r)!)}` : ""}</p></div>
                <span className="shrink-0"><Tag tone={tag[1] as "red" | "orange" | "blue" | "purple"}>{tag[0]}</Tag></span>
              </Link>))}
            {needs.length > 5 && <p className="pt-3 text-sm"><Link href="/city-vibe/review" className="font-semibold text-sky-700 hover:underline">{needs.length - 5} more in the review queue</Link></p>}
          </Card>

          <Card title="New official warnings" description={newFound.length ? "Found automatically. Turn one into a draft or dismiss it." : undefined} action={<Button asChild variant="outline" size="sm"><Link href="/city-vibe/inbox">Open inbox</Link></Button>}>
            {newFound.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-muted/50 p-4 text-muted-foreground"><LuInbox className="size-6 shrink-0" /><p className="text-sm">No new warnings. Official sources are checked every few minutes.</p></div>
            ) : newFound.slice(0, 4).map((r) => (
              <Link key={String(r._id)} href="/city-vibe/inbox" className="-mx-2 flex items-center justify-between gap-3 rounded-xl border-b px-2 py-3 transition-colors last:border-b-0 hover:bg-muted/50">
                <div className="min-w-0"><p className="truncate font-semibold">{r.cap.event}</p><p className="text-xs text-muted-foreground">{cityName(r.cityName)} · {r.sourceName}</p></div>
                <span className="shrink-0"><Tag tone="orange">{r.cap.severity}</Tag></span>
              </Link>))}
            {newFound.length > 4 && <p className="pt-3 text-sm"><Link href="/city-vibe/inbox" className="font-semibold text-sky-700 hover:underline">{newFound.length - 4} more in the inbox</Link></p>}
          </Card>
          <Card title="Source health" description={feedsOn.length ? `${feedsOn.length - feedsDown.length} of ${plural(feedsOn.length, "automatic source")} reachable` : undefined}>
            {feedsOn.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-muted/50 p-4 text-muted-foreground"><LuInbox className="size-6 shrink-0" /><p className="text-sm">No automatic sources are on.{user.role === "SUPER_ADMIN" ? " Add one in Settings." : ""}</p></div>
            ) : feedsDown.length === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-emerald-900"><LuCircleCheck className="size-6 shrink-0" /><div><p className="font-semibold">All sources reachable</p><p className="text-sm">Last good read: {hm(feedsOn.map((x) => x.lastSuccessAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? now)}.</p></div></div>
            ) : feedsDown.map((s) => (
              <div key={String(s._id)} className="-mx-2 flex items-center justify-between gap-3 border-b px-2 py-3 last:border-b-0">
                <div className="min-w-0"><p className="truncate font-semibold">{s.name}</p><p className="truncate text-xs text-muted-foreground">{s.lastError ?? "Could not be reached."} Tell the city manager.</p></div>
                <span className="shrink-0"><Tag tone="red">Unreachable</Tag></span>
              </div>))}
          </Card>
        </div>
      </div>
    </div>
  );
}
