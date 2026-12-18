"use client";
import { Button } from "@/components/ui/button";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, ErrorBar, Field, FieldGrid, PageHead, Row, Tag } from "./kit";
import { Input } from "./ui/input";
import { DateTimePicker } from "./datetime-picker";
import { Textarea } from "./ui/textarea";
import { NativeSelect } from "./ui/native-select";
import { Switch } from "./ui/switch";
import { Label } from "./ui/label";
import { cn } from "@/lib/utils";
import { NEW_CITY } from "@/lib/city-option";
import {
  STEPS, TIME_FIELDS, SCOPE_OPTS, IMPACT_OPTS, SEVERITY_OPTS, PRIORITY_OPTS,
  type CategoryDef,
} from "@/lib/item-fields";

type V = Record<string, string | boolean>;
export interface EditorProps {
  categories: CategoryDef[];
  action: (f: FormData) => void | Promise<void>;
  cities: { code: string; name: string }[];
  defaults: { v: V };
  hidden?: Record<string, string>;
  title: string; sub?: string; error?: string;
  statuses: { approval: string; verification: string; publication: string; incident: string };
  meta: { createdBy: string; revision: string };
  policies: Record<string, { expiry: string; verification: string; urgency?: string; freshnessMinutes: number }>;
}


export function ItemEditor({ action, cities, categories, defaults, hidden, title, error, statuses, meta, policies }: EditorProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [v, setV] = useState<V>(defaults.v);
  const s = (k: string) => String(v[k] ?? "");
  const on = (k: string) => Boolean(v[k]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const t = e.target;
    setV((p) => ({ ...p, [k]: t instanceof HTMLInputElement && t.type === "checkbox" ? t.checked : t.value }));
  };

  const cat = s("categoryCode");
  const catDef = categories.find((c) => c.code === cat) ?? categories[0]!;
  const pol = policies[cat];
  const endLabel = pol?.expiry === "OFFER_VALIDITY" ? "Offer validity end *" : pol?.expiry === "EVENT_END" ? "Event end (optional)" : "Expected incident end";
  const adding = s("cityName") === NEW_CITY;

  const input = (name: string, label: string, o: { type?: string; hint?: string; full?: boolean; max?: number } = {}) => (
    <Field label={label} hint={o.hint} full={o.full}>
      <Input name={name} type={o.type ?? "text"} value={s(name)} onChange={set(name)} maxLength={o.max} />
    </Field>
  );
  const when = (name: string, label: string, o: { hint?: string; clearable?: boolean } = {}) => (
    <Field label={label} hint={o.hint}><DateTimePicker name={name} label={label} value={s(name)} clearable={o.clearable} onChange={(val) => setV((p) => ({ ...p, [name]: val }))} /></Field>
  );
  const area = (name: string, label: string, max?: number) => (
    <Field label={label} full><Textarea name={name} value={s(name)} onChange={set(name)} maxLength={max} rows={3} /></Field>
  );
  const select = (name: string, label: string, opts: [string, string][], o: { full?: boolean } = {}) => (
    <Field label={label} full={o.full}><NativeSelect name={name} value={s(name)} onChange={set(name)}>{!s(name) && <option value="">Choose…</option>}{opts.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</NativeSelect></Field>
  );

  const last = step === STEPS.length - 1;
  const h2 = "mb-3 text-lg font-bold tracking-tight";
  return (
    <form id="itemform" action={action}>
      {Object.entries(hidden ?? {}).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}
      <PageHead title={title} description="Fill in each step, then submit it for a second person to verify. You can save a draft at any time." actions={<>
        <Button variant="outline" type="submit" name="intent" value="draft">Save draft</Button>
        <Button variant="default" type="submit" name="intent" value="submit">Submit for verification</Button>
      </>} />
      <ErrorBar>{error}</ErrorBar>

      <div className="max-w-5xl">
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
            <h2 className={h2}>What is happening?</h2><p className="-mt-2 mb-4 text-sm text-muted-foreground">The basics people see first: where, what kind, and a clear headline.</p>
            <FieldGrid className="lg:grid-cols-3">
              <Field label="City *"><NativeSelect name="cityName" value={s("cityName")} onChange={set("cityName")}>
                {cities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}<option value={NEW_CITY}>+ Add a new city…</option></NativeSelect></Field>
              {adding && (
                <div className="grid gap-3 rounded-lg border border-dashed border-brand-purple/50 bg-violet-50/40 p-3 sm:col-span-full sm:grid-cols-2">
                  <p className="text-xs text-muted-foreground sm:col-span-2">The city is saved when you save this city vibe, and then appears in the dropdown for everyone.</p>
                  {input("newCityName", "City name *")}
                  {input("newCityState", "State *")}
                  {input("newCityLat", "Latitude (optional)", { type: "number", hint: "Helps match official weather alerts by map location" })}
                  {input("newCityLon", "Longitude (optional)", { type: "number" })}
                </div>
              )}
              <Field label="Category *"><NativeSelect name="categoryCode" value={cat} onChange={(e) => { const code = e.target.value; setV((p) => ({ ...Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith("d_"))), categoryCode: code, subtype: "", priority: policies[code]?.urgency ?? p.priority })); }}>
                {categories.filter((c) => c.active || c.code === cat).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
              <Field label="Type *"><NativeSelect name="subtype" value={s("subtype")} onChange={set("subtype")}>
                <option value="">Choose…</option>{catDef.subtypes.map((n) => <option key={n} value={n}>{n}</option>)}</NativeSelect></Field>
              <Field label="Headline * (up to 70 characters)" full><Input name="title" value={s("title")} onChange={set("title")} maxLength={70} /></Field>
              {area("flashText", "Short description (optional, up to 150 characters)", 150)}
              {area("description", "Full description (optional, up to 1,000 characters)", 1000)}
            </FieldGrid>
            {catDef.fields.length > 0 && (<>
              <h2 className={cn(h2, "mt-7 border-t pt-6")}>{catDef.name} details</h2>
              <FieldGrid className="lg:grid-cols-3">
                {catDef.fields.map((f) => <Fragment key={f.key}>{TIME_FIELDS.has(f.key) ? when(`d_${f.key}`, f.label, { clearable: true }) : input(`d_${f.key}`, f.label, { hint: f.key === "roadIds" ? "Separate several with commas" : undefined })}</Fragment>)}
              </FieldGrid>
            </>)}
          </section>

          <section hidden={step !== 1}>
            <h2 className={h2}>Where and how much does it matter?</h2><p className="-mt-2 mb-4 text-sm text-muted-foreground">Who it affects and how serious it is.</p>
            <FieldGrid>
              {select("scope", "Area affected *", SCOPE_OPTS)}
              {input("locations", "Place or location name", { hint: "Separate several with commas, for example Golden Temple, Hall Bazaar" })}
              {select("impact", "Impact *", IMPACT_OPTS)}
              <Label className="items-center justify-between self-start rounded-lg border p-2.5 text-sm font-semibold sm:mt-[1.375rem]"><span>Affects travel</span><Switch name="travelImpact" checked={on("travelImpact")} onCheckedChange={(c) => setV((p) => ({ ...p, travelImpact: c }))} /></Label>
            </FieldGrid>
          </section>

          <section hidden={step !== 2}>
            <h2 className={h2}>When does it happen?</h2><p className="-mt-2 mb-4 text-sm text-muted-foreground">When it starts and, if known, when it ends. Customers see it from the start until the end. Times are in the city’s timezone.</p>
            <FieldGrid>
              {when("incidentStart", "Starts *")}
              {when("expectedEnd", endLabel.replace("Expected incident end", "Expected end"), { clearable: true })}
              {pol?.expiry === "EVENT_END" && !s("expectedEnd") && !s("expectedEndReason")
                ? <input type="hidden" name="expectedEndReason" value="End time not given" />
                : input("expectedEndReason", "Why is the end unknown?", { hint: "Only needed when there is no expected end" })}
              {when("reviewDueAt", "Check again by *", { hint: "The city vibe hides if it is not re-checked by then" })}
            </FieldGrid>
          </section>

          <section hidden={step !== 3}>
            <h2 className={h2}>How should it look?</h2><p className="-mt-2 mb-4 text-sm text-muted-foreground">How it is ranked and who it is shown to.</p>
            <FieldGrid>
              {select("severity", "Severity", SEVERITY_OPTS)}
              <Field label="Priority"><NativeSelect name="priority" value={s("priority")} onChange={set("priority")}>{!s("priority") && <option value="">Choose…</option>}{PRIORITY_OPTS.map((p) => <option key={p}>{p}</option>)}</NativeSelect></Field>
            </FieldGrid>
          </section>


          <section hidden={step !== 4}>
            <h2 className={h2}>Review and notes</h2><p className="-mt-2 mb-4 text-sm text-muted-foreground">Staff-only notes. Customers never see these.</p>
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

          <div className="mt-6 flex items-center justify-between border-t pt-4">
            <Button type="button" variant="ghost" onClick={() => (step === 0 ? router.back() : setStep((n) => n - 1))}>{step === 0 ? "← Cancel" : "← Previous"}</Button>
            {last ? <Button variant="default" type="submit" name="intent" value="submit">Submit for verification</Button>
              : <Button variant="default" type="button" onClick={() => setStep((n) => n + 1)}>Continue →</Button>}
          </div>
        </Card>
      </div>
    </form>
  );
}
