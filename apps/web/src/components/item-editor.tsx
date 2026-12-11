"use client";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { CATALOG } from "@cv/domain";
import { Card, Field, PageHead, Tag } from "./kit";
import { PulseCard } from "./pulse";
import {
  DETAIL_FIELDS, STEPS, SCOPE_OPTS, IMPACT_OPTS, SEVERITY_OPTS, PRIORITY_OPTS, AUDIENCE_OPTS, LANG_OPTS, ENTRY_OPTS,
} from "@/lib/item-fields";

type V = Record<string, string | boolean>;
interface Win { s: string; e: string }
interface Ref { i: string; r: string }
export interface EditorProps {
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

export function ItemEditor({ action, cities, defaults, hidden, title, error, statuses, meta, lockCategory, policies }: EditorProps) {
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
  const catDef = CATALOG.find((c) => c.code === cat) ?? CATALOG[2]!;
  const pol = policies[cat];
  const endLabel = pol?.expiry === "OFFER_VALIDITY" ? "Offer validity end *" : pol?.expiry === "EVENT_END" ? "Event end *" : "Expected incident end";
  const city = cities.find((c) => c.code === s("cityId")) ?? cities[0];
  const tzTag = city?.tz === "Asia/Kolkata" ? "IST" : (city?.tz ?? "");

  const input = (name: string, label: string, o: { type?: string; hint?: string; full?: boolean; max?: number } = {}) => (
    <Field label={label} hint={o.hint} full={o.full}>
      <input name={name} type={o.type ?? "text"} value={s(name)} onChange={set(name)} maxLength={o.max} />
    </Field>
  );
  const area = (name: string, label: string, max?: number) => (
    <div className="full"><Field label={label}><textarea name={name} value={s(name)} onChange={set(name)} maxLength={max} /></Field></div>
  );
  const select = (name: string, label: string, opts: [string, string][], o: { full?: boolean } = {}) => (
    <Field label={label} full={o.full}><select name={name} value={s(name)} onChange={set(name)}>{opts.map(([val, l]) => <option key={val} value={val}>{l}</option>)}</select></Field>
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
  return (
    <form id="itemform" action={action}>
      {Object.entries(hidden ?? {}).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}
      <PageHead title={title} actions={<>
        <Button variant="outline" type="submit" name="intent" value="draft">Save draft</Button>
        <Button variant="default" type="submit" name="intent" value="submit">Submit for verification</Button>
      </>} />
      {error && <div role="alert" className="errorbar">{error}</div>}

      <div className="grid formlayout">
        <Card>
          <div className="stepper" role="tablist" aria-label="Editor steps">
            {STEPS.map((l, i) => (
              <button key={l} type="button" role="tab" aria-selected={i === step} aria-current={i === step ? "step" : undefined} className={i === step ? "active" : ""} onClick={() => setStep(i)}>
                <span className="stepno">{i + 1}</span>{l}
              </button>
            ))}
          </div>
          <hr className="sep" style={{ marginTop: 0 }} />

          <section hidden={step !== 0}>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>1. Identification</h2>
            <div className="fieldgrid">
              <Field label="City *"><select name="cityId" value={s("cityId")} onChange={(e) => { set("cityId")(e); const c = cities.find((x) => x.code === e.target.value); if (c) setV((p) => ({ ...p, timezone: c.tz })); }}>
                {cities.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
              <Field label="Category *">{lockCategory ? <><input type="hidden" name="categoryCode" value={cat} /><input value={catDef.name} readOnly disabled /></> : <select name="categoryCode" value={cat} onChange={(e) => setV((p) => ({ ...p, categoryCode: e.target.value, subtype: "" }))}>
                {CATALOG.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>}</Field>
              <Field label="Subtype *"><select name="subtype" value={s("subtype")} onChange={set("subtype")}>
                <option value="">Choose…</option>{catDef.subtypes.map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
              <Field label="Language"><select name="language" value={s("language")} onChange={set("language")}>{LANG_OPTS.map((l) => <option key={l}>{l}</option>)}</select></Field>
              <div className="full"><Field label="Headline * · Max 70 characters"><input name="title" value={s("title")} onChange={set("title")} maxLength={70} /></Field></div>
              {area("flashText", "Flash text * · Max 150 characters", 150)}
              {area("description", "Description * · Max 1,000 characters", 1000)}
              {area("actionText", "Action / traveller guidance", 300)}
            </div>
            <hr className="sep" />
            <h2 style={{ fontSize: 15, marginBottom: 12 }}>Category-specific details</h2>
            <div className="fieldgrid">
              {(DETAIL_FIELDS[cat] ?? []).map((f) => input(`d_${f.key}`, f.label, { hint: f.key === "roadIds" || f.key === "affectedVehicles" ? "Separate several with commas" : undefined }))}
            </div>
          </section>

          <section hidden={step !== 1}>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>2. Location &amp; impact</h2>
            <div className="fieldgrid">
              {select("scope", "Geographic scope *", SCOPE_OPTS)}
              {input("locations", "Linked location / master ID", { hint: "Separate several with commas" })}
              {select("impact", "Impact *", IMPACT_OPTS)}
              <label className="switchrow" style={{ alignSelf: "end" }}><span>Affects travel</span><input type="checkbox" name="travelImpact" checked={on("travelImpact")} onChange={set("travelImpact")} /></label>
            </div>
            <div className="spacer" />
          </section>

          <section hidden={step !== 2}>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>3. Scheduling</h2>
            <div className="spacer" />
            <div className="fieldgrid">
              {input("incidentStart", "Incident start *", { type: "datetime-local" })}
              {input("expectedEnd", endLabel, { type: "datetime-local" })}
              {input("expectedEndReason", "Unknown end reason", { hint: "Required when there is no expected end" })}
              {input("reviewDueAt", "Review due *", { type: "datetime-local" })}
              <Field label="City timezone"><select name="timezone" value={s("timezone")} onChange={set("timezone")}>
                {[...new Set([...cities.map((c) => c.tz), s("timezone")])].map((t) => <option key={t}>{t}</option>)}</select></Field>
            </div>
            <hr className="sep" />
            <div className="cardhead"><h2>Display windows</h2><Button variant="outline" size="sm" type="button" onClick={() => setWins((w) => [...w, { s: "", e: "" }])} disabled={wins.length >= 20}>+ Add window</Button></div>
            {wins.map((w, i) => (
              <div className="windowrow" key={i}>
                <Field label="Start"><input type="datetime-local" name="ws" value={w.s} onChange={(e) => setWins((a) => a.map((x, j) => (j === i ? { ...x, s: e.target.value } : x)))} /></Field>
                <Field label="End (exclusive)"><input type="datetime-local" name="we" value={w.e} onChange={(e) => setWins((a) => a.map((x, j) => (j === i ? { ...x, e: e.target.value } : x)))} /></Field>
                <Button variant="destructive" size="sm" type="button" disabled={wins.length === 1} onClick={() => setWins((a) => a.filter((_, j) => j !== i))}>Remove</Button>
              </div>
            ))}
          </section>

          <section hidden={step !== 3}>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>4. Presentation</h2>
            <div className="fieldgrid">
              {select("severity", "Severity", SEVERITY_OPTS)}
              <Field label="Priority"><select name="priority" value={s("priority")} onChange={set("priority")}>{PRIORITY_OPTS.map((p) => <option key={p}>{p}</option>)}</select></Field>
              {select("audience", "Audience", AUDIENCE_OPTS)}
            </div>
          </section>

          <section hidden={step !== 4}>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>5. Evidence</h2>
            <div className="fieldgrid">
              <Field label="Entry mode"><select name="entryMode" value={s("entryMode")} onChange={set("entryMode")}>{ENTRY_OPTS.map((p) => <option key={p}>{p}</option>)}</select></Field>
              {input("issuer", "Issuer / registered source *")}
              {input("reference", "Official reference number")}
              {input("url", "Source URL", { hint: "Must start with http or https" })}
              {input("observedAt", "Published / observed at *", { type: "datetime-local" })}
              {input("expiresAt", pol?.expiry === "SOURCE_EXPIRY" ? "Source expires at *" : "Source expires at", { type: "datetime-local" })}
            </div>
            <hr className="sep" />
            <div className="cardhead"><h2>Additional references</h2><Button variant="outline" size="sm" type="button" onClick={() => setRefs((r) => [...r, { i: "", r: "" }])}>+ Add reference</Button></div>
            {refs.map((r, i) => (
              <div className="windowrow" key={i}>
                <Field label="Issuer"><input name="xi" value={r.i} onChange={(e) => setRefs((a) => a.map((x, j) => (j === i ? { ...x, i: e.target.value } : x)))} /></Field>
                <Field label="Reference or link"><input name="xr" value={r.r} onChange={(e) => setRefs((a) => a.map((x, j) => (j === i ? { ...x, r: e.target.value } : x)))} /></Field>
                <Button variant="destructive" size="sm" type="button" onClick={() => setRefs((a) => a.filter((_, j) => j !== i))}>Remove</Button>
              </div>
            ))}
          </section>

          <section hidden={step !== 5}>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>6. Governance</h2>
            <div className="statusgrid">
              {([["Approval", statuses.approval], ["Verification", statuses.verification], ["Publication", statuses.publication], ["Incident", statuses.incident]] as const).map(([k, val]) => (
                <div className="statusbox" key={k}><div className="tiny">{k}</div><div style={{ marginTop: 6 }}><Tag tone="gray">{val}</Tag></div></div>
              ))}
            </div>
            <div className="spacer" />
            {area("internalNotes", "Internal notes (never public)", 2000)}
            {pol?.verification === "STRICT" && <div className="lineitem"><span>Approval</span><strong>A second person must approve</strong></div>}
            <div className="lineitem"><span>Created by</span><strong>{meta.createdBy}</strong></div>
            <div className="lineitem"><span>Revision</span><strong>{meta.revision}</strong></div>
          </section>

          <div className="formfooter">
            <button type="button" onClick={() => setStep((n) => Math.max(0, n - 1))} disabled={step === 0}>← Previous</button>
            {last ? <Button variant="default" type="submit" name="intent" value="submit">Submit</Button>
              : <Button variant="default" type="button" onClick={() => setStep((n) => n + 1)}>Continue →</Button>}
          </div>
        </Card>

        <div className="stack sticky">
          <Card title="Customer preview">
            <PulseCard d={preview} />
          </Card>
          <Card title="Submission checklist">
            {([["Required identity", identityOk], ["Display windows", windowsOk], ["Source reference", sourceOk]] as const).map(([l, ok]) => (
              <div className="lineitem" key={l}><span>{l}</span><Tag tone={ok ? "green" : "orange"}>{ok ? "Completed" : "Incomplete"}</Tag></div>
            ))}
            <div className="lineitem"><span>DVU verification</span><Tag tone="orange">Pending</Tag></div>
          </Card>
        </div>
      </div>
    </form>
  );
}
