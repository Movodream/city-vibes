"use client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Button that opens a popover holding server-rendered content (usually a form). */
export function Pop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild><Button type="button" variant="outline" size="sm">{label}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-80">{children}</PopoverContent>
    </Popover>
  );
}
