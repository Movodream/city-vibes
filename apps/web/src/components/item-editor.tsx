"use client";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, ErrorBar, Field, FieldGrid, PageHead, Row, Tag } from "./kit";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { NativeSelect } from "./ui/native-select";
import { Switch } from "./ui/switch";
import { Label } from "./ui/label";
import { cn } from "@/lib/utils";
import { NEW_CITY } from "@/lib/city-option";
import { PulseCard } from "./pulse";
import {
  STEPS, SCOPE_OPTS, IMPACT_OPTS, SEVERITY_OPTS, PRIORITY_OPTS, AUDIENCE_OPTS, ENTRY_OPTS,
  type CategoryDef,
} from "@/lib/item-fields";

type V = Record<string, string | boolean>;
interface Win { s: string; e: string }
interface Ref { i: string; r: string }
export interface EditorProps {
  categories: CategoryDef[];
  languages: string[];
  action: (f: FormData) => void | Promise<void>;
  cities: { code: string; name: string; tz: string }[];
  defaults: { v: V; windows: Win[]; refs: Ref[] };
  hidden?: Record<string, string>;
  title: string; sub?: string; error?: string;
  statuses: { approval: string; verification: string; publication: string; incident: string };
  meta: { createdBy: string; revision: string };
  lockCategory?: boolean;
  policies: Record<string, { expiry: string; verification: string; freshnessMinutes: number }>;
}

const hhmm = (s: string) => (s ? s.slice(11, 16) : "");

export function ItemEditor({ action, cities, categories, languages, defaults, hidden, title, error, statuses, meta, lockCategory, policies }: EditorProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [v, setV] = useState<V>(defaults.v);
  const [wins, setWins] = useState<Win[]>(defaults.windows);
  const [refs, setRefs] = useState<Ref[]>(defaults.refs);
  const s = (k: string) => String(v[k] ?? "");
  const on = (k: string) => Boolean(v[k]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const t = e.target;
    setV((p) => ({ ...p, [k]: t instanceof HTMLInputElement && t.type === "checkbox" ? t.checked : t.value }));
  };

  const cat = s("categoryCode");
  const catDef = categories.find((c) => c.code === cat) ?? categories[0]!;
  const pol = policies[cat];
  const endLabel = pol?.expiry === "OFFER_VALIDITY" ? "Offer validity end *" : pol?.expiry === "EVENT_END" ? "Event end *" : "Expected incident end";
  const adding = s("cityName") === NEW_CITY;
  const city = adding ? { code: NEW_CITY, name: s("newCityName"), tz: "Asia/Kolkata" } : (cities.find((c) => c.code === s("cityName")) ?? cities[0]);
  const tzTag = city?.tz === "Asia/Kolkata" ? "IST" : (city?.tz ?? "");

  const input = (name: string, label: string, o: { type?: string; hint?: string; full?: boolean; max?: number } = {}) => (
    <Field label={label} hint={o.hint} full={o.full}>
      <Input name={name} type={o.type ?? "text"} value={s(name)} onChange={set(name)} maxLength={o.max} />
    </Field>
  );
  const area = (name: string, label: string, max?: number) => (
    <Field label={label} full><Textarea name={name} value={s(name)} onChange={set(name)} maxLength={max} rows={3} /></Field>
  );
  const select = (name: string, label: string, opts: [string, string][], o: { full?: boolean } = {}) => (
    <Field label={label} full={o.full}><NativeSelect name={name} value={s(name)} onChange={set(name)}>{!s(name) && <option value="">Choose…</option>}{opts.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</NativeSelect></Field>
  );

  const identityOk = Boolean(s("title") && s("flashText") && s("description") && s("subtype"));
  const windowsOk = wins.some((w) => w.s && w.e && w.s < w.e);
  const sourceOk = Boolean(s("issuer") && (s("url") || s("reference")));
  const first = wins.find((w) => w.s && w.e);
  const lastW = [...wins].reverse().find((w) => w.s && w.e);
  const inc = s("incidentStart");
  const preview = {
    category: catDef.name, state: inc && new Date(inc) <= new Date() ? ("Ongoing" as const) : ("Upcoming" as const),
    title: s("title"), flash: s("flashText"), city: city?.name ?? "", time: first && lastW ? `${hhmm(first.s)}–${hhmm(lastW.e)} ${tzTag}` : undefined,
    action: s("actionText") || undefined, source: s("issuer") ? `Source: ${s("issuer")}${s("observedAt") ? ` · ${hhmm(s("observedAt"))} ${tzTag}` : ""}` : undefined,
  };

  const last = step === STEPS.length - 1;
  const h2 = "mb-3 text-base font-bold";
  const rowGrid = "mb-2 grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]";
  return (
    <form id="itemform" action={action}>
      {Object.entries(hidden ?? {}).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}
      <PageHead title={title} description="Fill in each step, then submit it for a second person to verify. You can save a draft at any time." actions={<>
        <Button variant="outline" type="submit" name="intent" value="draft">Save draft</Button>
        <Button variant="default" type="submit" name="intent" value="submit">Submit for verification</Button>
      </>} />
      <ErrorBar>{error}</ErrorBar>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)]">
        <Card>
          <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto border-b pb-px" role="tablist" aria-label="Steps">
            {STEPS.map((l, i) => (
              <button key={l} type="button" role="tab" aria-selected={i === step} aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}
                className={cn("-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors", i === step ? "border-brand-blue text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
                <span className={cn("grid size-5 place-items-center rounded-full text-xs", i === step ? "bg-brand-gradient text-white" : "bg-slate-100")}>{i + 1}</span>{l}
              </button>
            ))}
          </div>

          <section hidden={step !== 0}>
            <h2 className={h2}>What is happening?</h2>
            <FieldGrid>
              <Field label="City *"><NativeSelect name="cityName" value={s("cityName")} onChange={(e) => { set("cityName")(e); const c = cities.find((x) => x.code === e.target.value); if (c) setV((p) => ({ ...p, timezone: c.tz })); }}>
                {cities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}<option value={NEW_CITY}>+ Add a new city…</option></NativeSelect></Field>
              {adding && (
                <div className="grid gap-3 rounded-lg border border-dashed border-brand-purple/50 bg-violet-50/40 p-3 sm:col-span-2 sm:grid-cols-2">
                  <p className="text-xs text-muted-foreground sm:col-span-2">The city is saved when you save this city vibe, and then appears in the dropdown for everyone.</p>
                  {input("newCityName", "City name *")}
                  {input("newCityState", "State *")}
                  {input("newCityLat", "Latitude (optional)", { type: "number", hint: "Helps match official weather alerts by map location" })}
                  {input("newCityLon", "Longitude (optional)", { type: "number" })}
                </div>
              )}
              <Field label="Category *">{lockCategory ? <><input type="hidden" name="categoryCode" value={cat} /><Input value={catDef.name} readOnly disabled /></> : <NativeSelect name="categoryCode" value={cat} onChange={(e) => setV((p) => ({ ...p, categoryCode: e.target.value, subtype: "" }))}>
                {categories.filter((c) => c.active || c.code === cat).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect>}</Field>
              <Field label="Type *"><NativeSelect name="subtype" value={s("subtype")} onChange={set("subtype")}>
                <option value="">Choose…</option>{catDef.subtypes.map((n) => <option key={n} value={n}>{n}</option>)}</NativeSelect></Field>
              <Field label="Language"><NativeSelect name="language" value={s("language")} onChange={set("language")}>{[...new Set([...languages, s("language")])].filter(Boolean).map((l) => <option key={l}>{l}</option>)}</NativeSelect></Field>
              <Field label="Headline * (up to 70 characters)" full><Input name="title" value={s("title")} onChange={set("title")} maxLength={70} /></Field>
              {input("externalRef", "Reference ID (optional)", { max: 60, hint: "Your own ID for this city vibe, for example the ID from your Excel sheet." })}
              {area("flashText", "Short text * (up to 150 characters)", 150)}
              {area("description", "Full description * (up to 1,000 characters)", 1000)}
              {area("actionText", "What should people do? (optional)", 300)}
            </FieldGrid>
            {catDef.fields.length > 0 && (<>
              <h2 className={cn(h2, "mt-5")}>{catDef.name} details</h2>
              <FieldGrid>
                {catDef.fields.map((f) => input(`d_${f.key}`, f.label, { hint: f.key === "roadIds" || f.key === "affectedVehicles" ? "Separate several with commas" : undefined }))}
              </FieldGrid>
            </>)}
          </section>

          <section hidden={step !== 1}>
            <h2 className={h2}>Where and how much does it matter?</h2>
            <FieldGrid>
              {select("scope", "Area affected *", SCOPE_OPTS)}
              {input("locations", "Place or location ID", { hint: "Separate several with commas" })}
              {select("impact", "Impact *", IMPACT_OPTS)}
              <Label className="items-center justify-between self-end rounded-lg border p-2.5 text-sm font-semibold"><span>Affects travel</span><Switch name="travelImpact" checked={on("travelImpact")} onCheckedChange={(c) => setV((p) => ({ ...p, travelImpact: c }))} /></Label>
            </FieldGrid>
          </section>

          <section hidden={step !== 2}>
            <h2 className={h2}>When does it happen?</h2>
            <FieldGrid>
              {input("incidentStart", "Starts *", { type: "datetime-local" })}
              {input("expectedEnd", endLabel.replace("Expected incident end", "Expected end"), { type: "datetime-local" })}
              {input("expectedEndReason", "Why is the end unknown?", { hint: "Only needed when there is no expected end" })}
              {input("reviewDueAt", "Check again by *", { type: "datetime-local", hint: "The city vibe hides if it is not re-checked by then" })}
              <Field label="Timezone"><NativeSelect name="timezone" value={s("timezone")} onChange={set("timezone")}>
                {[...new Set([...cities.map((c) => c.tz), s("timezone")])].map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
            </FieldGrid>
            <div className="mt-5 mb-2 flex items-center justify-between gap-3">
              <div><h2 className="text-base font-bold">When customers see it</h2><p className="text-xs text-muted-foreground">Add one or more time windows. Outside them, the city vibe stays hidden.</p></div>
              <Button variant="outline" size="sm" type="button" onClick={() => setWins((w) => [...w, { s: "", e: "" }])} disabled={wins.length >= 20}>+ Add window</Button>
            </div>
            {wins.map((w, i) => (
              <div className={rowGrid} key={i}>
                <Field label="From"><Input type="datetime-local" name="ws" value={w.s} onChange={(e) => setWins((a) => a.map((x, j) => (j === i ? { ...x, s: e.target.value } : x)))} /></Field>
                <Field label="Until"><Input type="datetime-local" name="we" value={w.e} onChange={(e) => setWins((a) => a.map((x, j) => (j === i ? { ...x, e: e.target.value } : x)))} /></Field>
                <Button variant="outline" size="sm" type="button" disabled={wins.length === 1} onClick={() => setWins((a) => a.filter((_, j) => j !== i))}>Remove</Button>
              </div>
            ))}
          </section>

          <section hidden={step !== 3}>
            <h2 className={h2}>How should it look?</h2>
            <FieldGrid>
              {select("severity", "Severity", SEVERITY_OPTS)}
              <Field label="Priority"><NativeSelect name="priority" value={s("priority")} onChange={set("priority")}>{!s("priority") && <option value="">Choose…</option>}{PRIORITY_OPTS.map((p) => <option key={p}>{p}</option>)}</NativeSelect></Field>
              {select("audience", "Who sees it", AUDIENCE_OPTS)}
            </FieldGrid>
          </section>

          <section hidden={step !== 4}>
            <h2 className={h2}>Where did this come from?</h2>
            <FieldGrid>
              <Field label="How was it entered"><NativeSelect name="entryMode" value={s("entryMode")} onChange={set("entryMode")}>{ENTRY_OPTS.map((p) => <option key={p}>{p}</option>)}</NativeSelect></Field>
              {input("issuer", "Issued by *")}
              {input("reference", "Official reference number")}
              {input("url", "Link to the source", { hint: "Must start with http or https. Give a link or a reference number." })}
              {input("observedAt", "Published at *", { type: "datetime-local" })}
              {input("expiresAt", pol?.expiry === "SOURCE_EXPIRY" ? "Source expires at *" : "Source expires at", { type: "datetime-local" })}
            </FieldGrid>
            <div className="mt-5 mb-2 flex items-center justify-between gap-3">
              <h2 className="text-base font-bold">More sources</h2>
              <Button variant="outline" size="sm" type="button" onClick={() => setRefs((r) => [...r, { i: "", r: "" }])}>+ Add source</Button>
            </div>
            {refs.map((r, i) => (
              <div className={rowGrid} key={i}>
                <Field label="Issued by"><Input name="xi" value={r.i} onChange={(e) => setRefs((a) => a.map((x, j) => (j === i ? { ...x, i: e.target.value } : x)))} /></Field>
                <Field label="Reference or link"><Input name="xr" value={r.r} onChange={(e) => setRefs((a) => a.map((x, j) => (j === i ? { ...x, r: e.target.value } : x)))} /></Field>
                <Button variant="outline" size="sm" type="button" onClick={() => setRefs((a) => a.filter((_, j) => j !== i))}>Remove</Button>
              </div>
            ))}
          </section>

          <section hidden={step !== 5}>
            <h2 className={h2}>Review and notes</h2>
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["Approval", statuses.approval], ["Verification", statuses.verification], ["Publication", statuses.publication], ["Incident", statuses.incident]] as const).map(([k, val]) => (
                <div className="rounded-lg border p-2.5" key={k}><div className="text-xs text-muted-foreground">{k}</div><div className="mt-1"><Tag tone="gray">{val}</Tag></div></div>
              ))}
            </div>
            <FieldGrid>{area("internalNotes", "Internal notes (staff only, never shown to customers)", 2000)}</FieldGrid>
            {pol?.verification === "STRICT" && <Row label="Approval">A second person must approve this</Row>}
            <Row label="Created by">{meta.createdBy}</Row>
            <Row label="Version">{meta.revision}</Row>
          </section>

          <div className="mt-5 flex items-center justify-between border-t pt-4">
            <Button type="button" variant="ghost" onClick={() => (step === 0 ? router.back() : setStep((n) => n - 1))}>{step === 0 ? "← Cancel" : "← Previous"}</Button>
            {last ? <Button variant="default" type="submit" name="intent" value="submit">Submit for verification</Button>
              : <Button variant="default" type="button" onClick={() => setStep((n) => n + 1)}>Continue →</Button>}
          </div>
        </Card>

        <div className="grid content-start gap-4 lg:sticky lg:top-20">
          <Card title="Customer preview" description="Updates as you type."><PulseCard d={preview} /></Card>
          <Card title="Ready to submit?">
            {([["Headline, text and type", identityOk], ["Display window", windowsOk], ["Source link or reference", sourceOk]] as const).map(([l, ok]) => (
              <Row key={l} label={l}><Tag tone={ok ? "green" : "orange"}>{ok ? "Done" : "Missing"}</Tag></Row>
            ))}
          </Card>
        </div>
      </div>
    </form>
  );
}
