"use client";
import { useState } from "react";
import { LuEye, LuEyeOff } from "react-icons/lu";
import { Input } from "@/components/ui/input";

/** Password field with a show / hide toggle. */
export function PasswordInput({ name = "password", autoComplete = "current-password", id, invalid, describedBy, onBlur, onChange, placeholder }: { placeholder?: string; name?: string; autoComplete?: string; id?: string; invalid?: boolean; describedBy?: string; onBlur?: () => void; onChange?: () => void }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} placeholder={placeholder} name={name} type={show ? "text" : "password"} autoComplete={autoComplete} aria-invalid={invalid} aria-describedby={describedBy} onBlur={onBlur} onChange={onChange} className="h-12 rounded-xl bg-[#F7F8FC] pr-12" />
      <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-blue">
        {show ? <LuEyeOff className="size-[18px]" /> : <LuEye className="size-[18px]" />}
      </button>
    </div>
  );
}
