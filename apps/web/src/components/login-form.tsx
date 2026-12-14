"use client";
import { useId, useRef, useState } from "react";
import { LuCircleAlert } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";
import { ErrorBar } from "@/components/kit";
import { checkLogin, type LoginErrors } from "@/lib/login-check";

/** Sign-in form. Mistakes are shown next to the field as soon as you leave it or press Sign in, before anything is sent. */
export function LoginForm({ action, serverError }: { action: (fd: FormData) => Promise<void>; serverError?: string }) {
  const id = useId();
  const [errors, setErrors] = useState<LoginErrors>({});
  const [touched, setTouched] = useState({ email: false, password: false });
  const form = useRef<HTMLFormElement>(null);
  const read = () => { const fd = new FormData(form.current!); return checkLogin(String(fd.get("email") ?? ""), String(fd.get("password") ?? "")); };
  const show = (k: "email" | "password") => setTouched((t) => ({ ...t, [k]: true }));
  const live = (k: "email" | "password") => { show(k); setErrors((e) => ({ ...e, [k]: read()[k] })); };
  const recheck = (k: "email" | "password") => { if (touched[k]) setErrors((e) => ({ ...e, [k]: read()[k] })); };

  const msg = (k: "email" | "password") => errors[k] && (
    <p id={`${id}-${k}`} role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-destructive"><LuCircleAlert className="size-3.5 shrink-0" />{errors[k]}</p>);

  return (
    <form ref={form} action={action} noValidate className="mt-8 grid gap-5"
      onSubmit={(e) => {
        const r = read(); setTouched({ email: true, password: true }); setErrors(r);
        if (r.email || r.password) { e.preventDefault(); form.current?.querySelector<HTMLInputElement>(r.email ? "[name=email]" : "[name=password]")?.focus(); }
      }}>
      <div>
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight">Sign in to City Vibe</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Verify and publish what is happening across eleven cities.</p>
      </div>
      <ErrorBar>{serverError}</ErrorBar>
      <div>
        <label htmlFor={`${id}-e`} className="mb-1.5 block text-xs font-semibold">Work email</label>
        <Input id={`${id}-e`} name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Enter your work email" maxLength={254}
          aria-invalid={!!errors.email} aria-describedby={errors.email ? `${id}-email` : undefined} onBlur={() => live("email")} onChange={() => recheck("email")} className="h-12 rounded-xl bg-[#F7F8FC]" />
        {msg("email")}
      </div>
      <div>
        <label htmlFor={`${id}-p`} className="mb-1.5 block text-xs font-semibold">Password</label>
        <PasswordInput placeholder="Enter your password" id={`${id}-p`} invalid={!!errors.password} describedBy={errors.password ? `${id}-password` : undefined} onBlur={() => live("password")} onChange={() => recheck("password")} />
        {msg("password")}
      </div>
      <Button variant="default" size="lg" className="mt-1 h-12 w-full rounded-xl text-base">Sign in</Button>
    </form>
  );
}
