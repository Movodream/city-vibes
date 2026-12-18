"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

const ROW = "input.bulk-row";
const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(ROW));
const EVT = "bulk:change";

/** Header checkbox: ticks or clears every row on this page that can be deleted. */
export function SelectAllBox() {
  const [state, setState] = useState<"none" | "some" | "all">("none");
  useEffect(() => {
    const sync = () => { const b = boxes(), n = b.filter((x) => x.checked).length; setState(n === 0 ? "none" : n === b.length ? "all" : "some"); };
    document.addEventListener("change", sync); document.addEventListener(EVT, sync); sync();
    return () => { document.removeEventListener("change", sync); document.removeEventListener(EVT, sync); };
  }, []);
  return (
    <input type="checkbox" aria-label="Select all city vibes on this page" className="size-4 cursor-pointer accent-[#1199FF]"
      checked={state === "all"} ref={(el) => { if (el) el.indeterminate = state === "some"; }}
      onChange={(e) => { boxes().forEach((x) => { x.checked = e.target.checked; }); document.dispatchEvent(new Event(EVT)); }} />
  );
}

/** Appears once something is ticked. Asks for confirmation, then sends the ticked IDs to the server action. */
export function BulkBar({ action, from, total, everything }: { action: (f: FormData) => void | Promise<void>; from: string; total: number; everything: boolean }) {
  const [n, setN] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const sync = () => setN(boxes().filter((x) => x.checked).length);
    document.addEventListener("change", sync); document.addEventListener(EVT, sync); sync();
    return () => { document.removeEventListener("change", sync); document.removeEventListener(EVT, sync); };
  }, []);
  if (n === 0) return null;
  const clear = () => { boxes().forEach((x) => { x.checked = false; }); document.dispatchEvent(new Event(EVT)); };
  return (
    <>
      <div className="mx-3 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm" role="status">
        <span><strong>{n}</strong> of {total} on this page selected</span>
        <span className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={clear}>Clear</Button>
          <Button type="button" variant="destructive" size="sm" onClick={() => setOpen(true)}>Delete selected</Button>
        </span>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={`Delete ${n} city vibe${n === 1 ? "" : "s"}?`} description="This can’t be undone.">
          <form action={action} className="grid gap-4">
            <input type="hidden" name="from" value={from} />
            {boxes().filter((x) => x.checked).map((x) => <input key={x.value} type="hidden" name="ids" value={x.value} />)}
            <p className="text-sm">
              {everything
                ? "Any that are live disappear from the customer app right away. Each one is recorded in History as deleted."
                : "Only city vibes that were never sent for review can be deleted. Any others are skipped and left as they are."}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button variant="destructive">Delete {n}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** One row's checkbox. It is a plain input so the server page can render it. */
export function RowBox({ id, label }: { id: string; label: string }) {
  return <input type="checkbox" value={id} aria-label={`Select ${label}`} className="bulk-row size-4 cursor-pointer accent-[#1199FF]" />;
}
