"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LuEye, LuPencil, LuTrash2 } from "react-icons/lu";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";

const ICONS: Record<string, React.ReactNode> = { View: <LuEye />, Edit: <LuPencil />, Delete: <LuTrash2 /> };
const SIZE = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-3xl" } as const;

/**
 * A button that opens a modal holding server-rendered content: a form, or read-only details.
 * The modal closes as soon as a form inside it is sent, and the page then shows the result.
 * (Kept under the name Pop so every existing screen picks up the new modal.)
 */
export function Pop({ label, title, description, children, danger, variant, size = "sm", triggerSize = "sm" }: {
  label: string; title?: string; description?: string; children: React.ReactNode; danger?: boolean; variant?: "default" | "outline" | "ghost"; size?: keyof typeof SIZE; triggerSize?: "default" | "sm";
  align?: "start" | "center" | "end"; width?: string; // accepted for older call sites
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{ICONS[label]
        ? <Button type="button" variant={danger ? "destructive" : (variant ?? "outline")} size="sm" aria-label={label} title={label} className="size-8 px-0 [&_svg]:size-4">{ICONS[label]}</Button>
        : <Button type="button" variant={danger ? "destructive" : (variant ?? "outline")} size={triggerSize}>{label}</Button>}</DialogTrigger>
      <DialogContent title={title ?? label} description={description} className={SIZE[size]}>
        <div onSubmitCapture={() => setTimeout(() => setOpen(false), 60)}>{children}</div>
      </DialogContent>
    </Dialog>
  );
}
