"use client";
import { useActionState, useState } from "react";
import { LuFileSpreadsheet, LuCircleCheck, LuTriangleAlert, LuCircleX, LuCopy } from "react-icons/lu";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, ErrorBar, Tag } from "@/components/kit";
import { FIELD_SPECS, type ImportState } from "@/lib/import-types";

type Action = (prev: ImportState, fd: FormData) => Promise<ImportState>;
const label = (k: string) => FIELD_SPECS.find((s) => s.key === k)?.label ?? k;

function Stat({ icon, n, label, tone }: { icon: React.ReactNode; n: number; label: string; tone: string }) {
  return (
    <div className="flex items-center gap-3"><span className={`grid size-10 place-items-center rounded-xl text-xl ${tone}`}>{icon}</span><div><div className="text-2xl leading-none font-extrabold">{n}</div><div className="mt-1 text-xs text-muted-foreground">{label}</div></div></div>
  );
}
function Chip({ on, label, n, onClick }: { on: boolean; label: string; n: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${on ? "border-brand-blue bg-sky-50 text-sky-800" : "text-muted-foreground hover:bg-slate-50"}`}>{label} <span className="ml-1 opacity-70">{n}</span></button>
  );
}

export function ImportForm({ action }: { action: Action }) {
  const [state, run, pending] = useActionState(action, {});
  const [pp, setPp] = useState({ page: 1, size: 25 });
  const [show, setShow] = useState<"all" | "check" | "skip">("all");
  const p = state.preview;
  const needsCheck = (r: { state: string; guessed: string[] }) => r.state === "ready" && r.guessed.length > 0;
  const shown = (p?.rows ?? []).filter((r) => show === "all" || (show === "check" ? needsCheck(r) : r.state === "skip"));
  const pg = paging({ page: String(pp.page), size: String(pp.size) }, shown.length);
  const ready = p?.rows.filter((r) => r.state === "ready").length ?? 0;
  const dup = p?.rows.filter((r) => r.state === "duplicate").length ?? 0;
  const skip = p?.rows.filter((r) => r.state === "skip").length ?? 0;

  if (state.done) {
    const d = state.done;
    return (
      <Card title={`${d.created.length} draft${d.created.length === 1 ? "" : "s"} created`} description="Nothing is live. Open each draft, fill in what is missing, then submit it for verification.">
        <div className="mb-3 flex flex-wrap gap-2">
          <Button asChild variant="default"><Link href="/city-vibe/items">Go to City Vibes</Link></Button>
          <Button asChild variant="outline"><Link href="/city-vibe/items/import">Import another file</Link></Button>
        </div>
        {d.duplicate > 0 && <p className="mb-2 text-sm text-muted-foreground">{d.duplicate} already imported earlier, so they were skipped.</p>}
        {d.failed.length > 0 && <ErrorBar>{d.failed.length} could not be saved: {d.failed.map((f) => `${f.title} (${f.error})`).join("; ")}</ErrorBar>}
        {d.created.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-b-0">
            <span className="min-w-0 truncate"><strong>{c.publicId}</strong> · {c.title}</span>
            <Button asChild variant="outline" size="sm"><Link href={`/city-vibe/items/${c.id}/edit`}>Complete it</Link></Button>
          </div>
        ))}
      </Card>
    );
  }

  const found = new Set(p?.columns.map((c) => c.field).filter(Boolean));
  const missingRequired = FIELD_SPECS.filter((s) => s.required && !found.has(s.key));
  const used = p?.columns.filter((c) => c.field) ?? [];
  const unused = p?.columns.filter((c) => !c.field) ?? [];
  const checkN = p?.rows.filter(needsCheck).length ?? 0;
  const pick = (k: "all" | "check" | "skip") => { setShow(k); setPp((x) => ({ ...x, page: 1 })); };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Card>
        <div className="flex items-start gap-4">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-50 text-2xl text-brand-blue"><LuFileSpreadsheet /></div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold">{p ? "Read a different file" : "Choose your Excel file"}</h2>
            <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">An .xlsx file, up to 5 MB and 300 rows, with City, Category and Headline columns. The heading row can be anywhere in the first 20 rows.</p>
            <form action={run} className="mt-3 flex flex-wrap items-center gap-3">
              <Input name="file" type="file" accept=".xlsx" required aria-label="Excel file" className="h-10 min-w-60 max-w-xl flex-1" />
              <Button variant={p ? "outline" : "default"} disabled={pending}>{pending ? "Reading file…" : "Read file"}</Button>
            </form>
            <p className="mt-3 text-sm text-muted-foreground">Not sure how to set it up? <a href="/city-vibe/items/import/sample" download className="font-semibold text-brand-blue underline-offset-2 hover:underline">Download the sample Excel sheet</a>. It has a column for every field in the new city vibe form, two example rows and the values you can use.</p>
            <ErrorBar>{state.error}</ErrorBar>
          </div>
        </div>
      </Card>

      {!p && (
        <Card title="Columns we understand" description="Name your columns like this and they are picked up automatically. Only City, Category and Headline are required.">
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {FIELD_SPECS.map((s) => (
              <div key={s.key} className="min-w-0 border-l-2 border-slate-200 pl-3">
                <div className="flex flex-wrap items-center gap-2 text-sm font-bold">{s.label}{s.required && <Tag tone="red">Required</Tag>}</div>
                <div className="text-xs text-muted-foreground">Saved as {s.to}. {s.rule}</div>
              </div>))}
          </div>
        </Card>
      )}

      {p && (
        <>
          {missingRequired.length > 0 && <ErrorBar>Your file has no {missingRequired.map((m) => m.label).join(", ")} column, so nothing can be imported. Add {missingRequired.length > 1 ? "them" : "it"} and read the file again.</ErrorBar>}
          <Card flush>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-4 p-4">
              <Stat icon={<LuCircleCheck />} n={ready} label="will be imported" tone="bg-emerald-50 text-emerald-600" />
              <Stat icon={<LuTriangleAlert />} n={checkN} label="need a quick check" tone="bg-amber-50 text-amber-600" />
              {dup > 0 && <Stat icon={<LuCopy />} n={dup} label="already imported" tone="bg-slate-100 text-slate-500" />}
              {skip > 0 && <Stat icon={<LuCircleX />} n={skip} label="can’t be imported" tone="bg-rose-50 text-rose-600" />}
              <form action={run} className="ml-auto">
                <input type="hidden" name="intent" value="import" /><input type="hidden" name="raw" value={p.raw} />
                <Button variant="default" disabled={pending || ready === 0}>{pending ? "Importing…" : `Import ${ready} draft${ready === 1 ? "" : "s"}`}</Button>
              </form>
            </div>
            <p className="border-t bg-slate-50/70 px-4 py-2.5 text-xs text-muted-foreground">Rows become drafts. Nothing reaches customers until someone verifies and approves it. Sheet “{p.sheet}”, headings on row {p.headerRow}, {p.rows.length} rows.</p>
          </Card>

          <Card flush>
            <details className="group">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden">
                <strong>{used.length} of your {p.columns.length} columns are used</strong>
                {unused.length > 0 && <span className="text-xs text-muted-foreground">Ignored: {unused.map((c) => c.header).join(", ")}</span>}
                <span className="ml-auto text-xs font-semibold text-sky-700 group-open:hidden">Show how each column is read</span><span className="ml-auto hidden text-xs font-semibold text-sky-700 group-open:inline">Hide</span>
              </summary>
              <Table>
                <TableHeader><TableRow><TableHead>Your column</TableHead><TableHead className="hidden sm:table-cell">First value</TableHead><TableHead>Saved as</TableHead><TableHead className="hidden lg:table-cell">How it is read</TableHead></TableRow></TableHeader>
                <TableBody>
                  {used.map((c) => { const s = FIELD_SPECS.find((x) => x.key === c.field) ?? { to: "Category detail", rule: "Saved with the category’s details." }; return (
                    <TableRow key={c.letter}>
                      <TableCell className="whitespace-normal"><span className="mr-2 inline-grid size-6 place-items-center rounded-md bg-muted text-[11px] font-bold">{c.letter}</span><strong>{c.header}</strong></TableCell>
                      <TableCell className="hidden max-w-56 truncate text-xs text-muted-foreground sm:table-cell">{c.sample || "—"}</TableCell>
                      <TableCell className="whitespace-normal font-semibold">{s.to}</TableCell>
                      <TableCell className="hidden whitespace-normal text-xs text-muted-foreground lg:table-cell">{s.rule}</TableCell>
                    </TableRow>); })}
                  {FIELD_SPECS.filter((s) => !found.has(s.key)).map((s) => (
                    <TableRow key={s.key} className="bg-muted/30">
                      <TableCell className="whitespace-normal">{s.required ? <Tag tone="red">Missing</Tag> : <Tag tone="gray">Not in file</Tag>} <span className="text-muted-foreground">{s.label}</span></TableCell>
                      <TableCell className="hidden sm:table-cell" /><TableCell className="whitespace-normal text-muted-foreground">{s.required ? "Needed to import" : `${s.to} stays empty`}</TableCell><TableCell className="hidden lg:table-cell" />
                    </TableRow>))}
                </TableBody>
              </Table>
            </details>
          </Card>

          <Card flush>
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
              <Chip on={show === "all"} onClick={() => pick("all")} label="All rows" n={p.rows.length} />
              {checkN > 0 && <Chip on={show === "check"} onClick={() => pick("check")} label="Need a check" n={checkN} />}
              {skip > 0 && <Chip on={show === "skip"} onClick={() => pick("skip")} label="Can’t be imported" n={skip} />}
            </div>
            {shown.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">No rows in this view.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead className="hidden w-12 sm:table-cell">Row</TableHead><TableHead>City Vibe</TableHead><TableHead>Result</TableHead></TableRow></TableHeader>
              <TableBody>{slicePage(shown, pg).map((r) => (
                <TableRow key={r.n} className="align-top">
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{r.n}</TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="font-semibold">{r.title || "—"}</div>
                    <div className="text-xs text-muted-foreground">{r.cityName} · {r.categoryName}</div>
                    {r.guessed.length > 0 && <ul className="mt-1.5 grid gap-0.5 text-xs text-amber-800">{r.guessed.map((g) => <li key={g} className="flex gap-1.5"><LuTriangleAlert className="mt-0.5 shrink-0" />{g}</li>)}</ul>}
                    {r.fields.length > 0 && (
                      <details className="mt-1.5 text-xs">
                        <summary className="cursor-pointer font-semibold text-sky-700">Details{r.state !== "skip" && r.todo.length > 0 ? ` · ${r.todo.length} to fill in later` : ""}</summary>
                        <dl className="mt-1.5 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-muted/40 p-2.5">
                          {r.fields.map((f) => (<div key={f.field} className="contents"><dt className="text-muted-foreground">{label(f.field)}</dt><dd className="min-w-0 break-words"><span className="text-foreground">{f.from}</span><span className="mx-1 text-muted-foreground">→</span><strong>{f.saved}</strong></dd></div>))}
                        </dl>
                        {r.state !== "skip" && r.todo.length > 0 && <p className="mt-1.5 text-muted-foreground"><strong className="text-foreground">To fill in after import:</strong> {r.todo.join(", ")}</p>}
                      </details>)}
                  </TableCell>
                  <TableCell className="whitespace-normal">{r.state === "ready" ? <Tag tone={r.guessed.length ? "orange" : "green"}>{r.guessed.length ? "Check, then import" : "Will import"}</Tag> : r.state === "duplicate" ? <Tag>Already imported</Tag> : <Tag tone="red">Skipped</Tag>}{r.reason && <div className="mt-1 max-w-56 text-xs text-rose-700">{r.reason}</div>}</TableCell>
                </TableRow>))}</TableBody>
            </Table>)}
            <Pager p={pg} noun="rows" onChange={setPp} />
          </Card>
        </>
      )}
    </div>
  );
}
