"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"
import { useFormStatus } from "react-dom"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] text-sm font-semibold whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-gradient-to-r from-[#1199ff] to-[#7c5cff] text-white shadow-[0_6px_16px_-6px_rgba(124,92,255,.55),inset_0_1px_0_rgba(255,255,255,.25)] hover:brightness-110 hover:shadow-[0_8px_20px_-6px_rgba(124,92,255,.65)]",
        destructive: "border border-[#f0c7ce] bg-white text-destructive shadow-xs hover:bg-[#fff5f7]",
        outline: "border border-[#dfe5ef] bg-white text-[#172033] shadow-[0_1px_2px_rgba(23,32,51,.05)] hover:border-[#1199ff] hover:text-[#0b73c2] hover:bg-[#f4faff]",
        secondary: "bg-secondary text-secondary-foreground hover:bg-[#e8edf5]",
        ghost: "text-[#68758a] hover:bg-secondary hover:text-foreground",
        link: "text-[#147ec1] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 text-[13px]",
        sm: "h-8 gap-1.5 px-3 text-xs",
        lg: "h-11 px-6 text-sm",
        icon: "size-9",
        "icon-sm": "size-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  type,
  disabled,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"
  // A submit button inside a form waits while that form is being sent, so a double click can't send it twice.
  const { pending } = useFormStatus()
  const submitting = pending && !asChild && (type === undefined || type === "submit")

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      type={asChild ? undefined : type}
      disabled={disabled || submitting}
      aria-busy={submitting || undefined}
      className={cn(buttonVariants({ variant, size, className }), submitting && "animate-pulse")}
      {...props}
    />
  )
}

export { Button, buttonVariants }
