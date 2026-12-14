"use client";
import { act } from "@/app/city-vibe/items/actions";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Hidden } from "./reason";
import { Field } from "./kit";
import { Textarea } from "@/components/ui/textarea";

/** Actions that change what people see ask for a reason first; it is saved in the history. */
export function WithReason({ id, lock, action, label, confirm, danger, back, small }: { id: string; lock: number; action: string; label: string; confirm: string; danger?: boolean; align?: "right"; back?: string; small?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild><Button type="button" variant={danger ? "destructive" : "outline"} size={small ? "sm" : "default"}>{label}</Button></PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-80 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto">
        <form action={act} className="grid gap-3">
          <Hidden id={id} lock={lock} action={action} back={back} />
          <Field label="Why? (saved in the history)"><Textarea name="reason" required rows={3} /></Field>
          <Button variant={danger ? "destructive" : "default"}>{confirm}</Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
