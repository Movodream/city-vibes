"use client";
import * as React from "react";
import { LuX } from "react-icons/lu";
import { Dialog as D } from "radix-ui";
import { cn } from "@/lib/utils";

const Dialog = D.Root, DialogTrigger = D.Trigger, DialogClose = D.Close;

/** A bottom sheet on phones and a centred window from the sm breakpoint up. The body scrolls, the header stays put. */
function DialogContent({ className, children, title, description, ...props }: React.ComponentProps<typeof D.Content> & { title: string; description?: string }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-[#172033]/45 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <D.Content
        {...props}
        aria-describedby={description ? undefined : undefined}
        className={cn(
          "fixed z-50 flex max-h-[92dvh] w-full flex-col bg-white shadow-2xl outline-none",
          "inset-x-0 bottom-0 rounded-t-2xl data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-8 data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
          "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[86dvh] sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:data-[state=open]:zoom-in-95 sm:data-[state=open]:slide-in-from-bottom-0",
          className)}>
        <div className="h-1 w-full shrink-0 rounded-t-2xl bg-brand-gradient" />
        <header className="flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <D.Title className="text-lg font-bold leading-tight">{title}</D.Title>
            {description ? <D.Description className="mt-1 text-sm text-muted-foreground">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
          </div>
          <D.Close aria-label="Close" className="-mr-1.5 grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-blue"><LuX className="size-5" /></D.Close>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
      </D.Content>
    </D.Portal>
  );
}
export { Dialog, DialogTrigger, DialogClose, DialogContent };
