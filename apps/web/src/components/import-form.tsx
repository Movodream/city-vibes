"use client";
import { useActionState, useState } from "react";
import { Pager } from "@/components/pager";
import { paging, slicePage } from "@/lib/paginate";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, ErrorBar, Field, Tag } from "@/components/kit";
import { FIELD_SPECS, type ImportState } from "@/lib/import-types";

type Action = (prev: ImportState, fd: FormData) => Promise<ImportState>;
const label = (k: string) => FIELD_SPECS.find((s) => s.key === k)?.label ?? k;

export function ImportForm({ action }: { action: Action }) {
  const [state, run, pending] = useActionState(action, {});
  const [pp, setPp] = useState({ page: 1, size: 25 });
  const p = state.preview;
  const pg = paging({ page: String(pp.page), size: String(pp.size) }, p?.rows.length ?? 0);
  const ready = p?.rows.filter((r) => r.state === "ready").length ?? 0;
  const dup = p?.rows.filter((r) => r.state === "duplicate").length ?? 0;
  const skip = p?.rows.filter((r) => r.state === "skip").length ?? 0;

  if (state.done) {
    const d = state.done;
    return (
      <Card title={`${d.created.length} draft${d.created.length === 1 ? "" : "s"} created`} description="Nothing is live. Open each draft, fill in what is missing, then submit it for verification.">
        <div className="mb-3 flex flex-wrap gap-2">
          <Button asChild variant="default"><Link href="/city-vibe/items">Go to Alerts</Link></Button>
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
  const unused = p?.columns.filter((c) => !c.field) ?? [];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Card title="1. Choose your Excel file" description="An .xlsx file with City, Category and Headline columns. The header row can be anywhere in the first 20 rows.">
        <form action={run} className="grid gap-3 sm:max-w-xl">
          <Field label="Excel file (.xlsx, up to 5 MB, 300 rows)"><Input name="file" type="file" accept=".xlsx" required /></Field>
          <div><Button variant="default" disabled={pending}>{pending ? "Reading file…" : "Read file"}</Button></div>
        </form>
        <ErrorBar>{state.error}</ErrorBar>
      </Card>

      {!p && (
        <Card title="Columns we understand" description="Name your columns like this and they are picked up automatically." flush>
          <Table>
            <TableHeader><TableRow><TableHead>Excel column</TableHead><TableHead>Saved as</TableHead><TableHead className="hidden md:table-cell">How it is read</TableHead></TableRow></TableHeader>
            <TableBody>{FIELD_SPECS.map((s) => (
              <TableRow key={s.key}><TableCell className="whitespace-normal"><strong>{s.label}</strong> {s.required && <Tag tone="red">Required</Tag>}</TableCell><TableCell className="whitespace-normal">{s.to}</TableCell><TableCell className="hidden whitespace-normal text-xs text-muted-foreground md:table-cell">{s.rule}</TableCell></TableRow>))}</TableBody>
          </Table>
        </Card>
      )}

      {p && (
        <>
          <Card title={`2. How your columns are used`} description={`Sheet “${p.sheet}”, headings on row ${p.headerRow}, ${p.rows.length} data rows.`} flush>
            {missingRequired.length > 0 && <div className="p-4"><ErrorBar>Missing required column{missingRequired.length > 1 ? "s" : ""}: {missingRequired.map((m) => m.label).join(", ")}.</ErrorBar></div>}
            <Table>
              <TableHeader><TableRow><TableHead>Your Excel column</TableHead><TableHead className="hidden sm:table-cell">First value</TableHead><TableHead>Saved as</TableHead><TableHead className="hidden lg:table-cell">How it is read</TableHead></TableRow></TableHeader>
              <TableBody>
                {p.columns.filter((c) => c.field).map((c) => { const s = FIELD_SPECS.find((x) => x.key === c.field)!; return (
                  <TableRow key={c.letter}>
                    <TableCell className="whitespace-normal"><span className="mr-2 inline-grid size-6 place-items-center rounded-md bg-muted text-[11px] font-bold">{c.letter}</span><strong>{c.header}</strong></TableCell>
                    <TableCell className="hidden max-w-56 truncate text-xs text-muted-foreground sm:table-cell">{c.sample || "—"}</TableCell>
                    <TableCell className="whitespace-normal"><span className="mr-1.5 text-muted-foreground">→</span><strong>{s.to}</strong></TableCell>
                    <TableCell className="hidden whitespace-normal text-xs text-muted-foreground lg:table-cell">{s.rule}</TableCell>
                  </TableRow>); })}
                {FIELD_SPECS.filter((s) => !found.has(s.key)).map((s) => (
                  <TableRow key={s.key} className="bg-muted/30">
                    <TableCell className="whitespace-normal">{s.required ? <Tag tone="red">Missing</Tag> : <Tag tone="gray">Not in file</Tag>} <span className="text-muted-foreground">{s.label}</span></TableCell>
                    <TableCell className="hidden sm:table-cell" /><TableCell className="whitespace-normal text-muted-foreground">{s.required ? "Needed to import" : `${s.to} will be left empty`}</TableCell><TableCell className="hidden lg:table-cell" />
                  </TableRow>))}
              </TableBody>
            </Table>
            {unused.length > 0 && <p className="border-t px-4 py-3 text-xs text-muted-foreground"><strong>Not used:</strong> {unused.map((c) => `${c.letter} · ${c.header}`).join(", ")}</p>}
          </Card>

          <Card title="3. Check each row" description="Drafts only. Nothing goes live until it is verified and approved. Open a row to see what each cell becomes." flush>
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 text-sm">
              <Tag tone="green">{ready} will be imported</Tag>
              {dup > 0 && <Tag tone="gray">{dup} already imported</Tag>}
              {skip > 0 && <Tag tone="red">{skip} can’t be imported</Tag>}
              <form action={run} className="ml-auto">
                <input type="hidden" name="intent" value="import" /><input type="hidden" name="raw" value={p.raw} />
                <Button variant="default" disabled={pending || ready === 0}>{pending ? "Importing…" : `Import ${ready} draft${ready === 1 ? "" : "s"}`}</Button>
              </form>
            </div>
            <Table>
              <TableHeader><TableRow><TableHead className="hidden sm:table-cell">Row</TableHead><TableHead>Alert</TableHead><TableHead className="hidden md:table-cell">City</TableHead><TableHead>Result</TableHead><TableHead className="hidden lg:table-cell">Still to fill in</TableHead></TableRow></TableHeader>
              <TableBody>{slicePage(p.rows, pg).map((r) => (
                <TableRow key={r.n} className="align-top">
                  <TableCell className="hidden sm:table-cell">{r.n}</TableCell>
                  <TableCell className="whitespace-normal">
                    <strong>{r.title || "—"}</strong><div className="text-xs text-muted-foreground">{r.ref ? `${r.ref} · ` : ""}{r.categoryName} · {r.cityName}</div>
                    {r.fields.length > 0 && (
                      <details className="mt-1.5 text-xs">
                        <summary className="cursor-pointer font-semibold text-sky-700">What gets saved</summary>
                        <dl className="mt-1.5 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-muted/40 p-2.5">
                          {r.fields.map((f) => (<div key={f.field} className="contents"><dt className="text-muted-foreground">{label(f.field)}</dt><dd className="min-w-0 break-words"><span className="text-foreground">{f.from}</span><span className="mx-1 text-muted-foreground">→</span><strong>{f.saved}</strong></dd></div>))}
                        </dl>
                      </details>)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{r.cityName}</TableCell>
                  <TableCell className="whitespace-normal">{r.state === "ready" ? <Tag tone="green">Will import</Tag> : r.state === "duplicate" ? <Tag>Already imported</Tag> : <Tag tone="red">Skipped</Tag>}{r.reason && <div className="mt-1 text-xs text-rose-700">{r.reason}</div>}</TableCell>
                  <TableCell className="hidden whitespace-normal text-xs text-muted-foreground lg:table-cell">{r.state === "skip" ? "—" : r.todo.length ? r.todo.join(", ") : "Ready to submit"}{r.guessed.length > 0 && <div className="mt-1 text-amber-700">{r.guessed.join(". ")}</div>}</TableCell>
                </TableRow>))}</TableBody>
            </Table>
            <Pager p={pg} noun="rows" onChange={setPp} />
          </Card>
        </>
      )}
    </div>
  );
}
