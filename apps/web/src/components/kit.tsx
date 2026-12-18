import Link from "next/link";
import { Icon, type IconName } from "./icons";
import { Alert, AlertDescription } from "./ui/alert";
import { Badge } from "./ui/badge";
import { Card as ShCard, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Label } from "./ui/label";
import { cn } from "@/lib/utils";

export type TagTone = "green" | "orange" | "red" | "blue" | "purple" | "gray" | "pink";

const TONES: Record<TagTone, string> = {
  green: "bg-emerald-50 text-emerald-800", orange: "bg-amber-50 text-amber-800", red: "bg-rose-50 text-rose-700",
  blue: "bg-sky-50 text-sky-700", purple: "bg-violet-50 text-violet-700", pink: "bg-pink-50 text-pink-700", gray: "bg-slate-100 text-slate-600",
};

/** A short status label. Colour carries the meaning: green is good, amber needs a person, red is a problem. */
export function Tag({ tone = "gray", children }: { tone?: TagTone; children: React.ReactNode }) {
  return (
    <Badge variant="secondary" className={cn("gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", TONES[tone])}>
      <span className="size-1.5 rounded-full bg-current" />{children}
    </Badge>
  );
}

/** Page title, one plain sentence about what the page is for, and the page's main actions. */
export function PageHead({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex items-center gap-3 text-2xl font-extrabold before:h-6 before:w-1 before:shrink-0 before:rounded before:bg-gradient-to-b before:from-brand-blue before:via-brand-purple before:to-brand-pink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const KPI_TONE = { purple: "bg-violet-50 text-brand-purple", orange: "bg-pink-50 text-brand-pink", green: "bg-emerald-50 text-success", default: "bg-sky-50 text-brand-blue" };

export function Kpi({ label, value, sub, icon, tone, href }: { label: string; value: React.ReactNode; sub?: string; icon: IconName; tone?: "purple" | "orange" | "green"; href?: string }) {
  const card = (
    <ShCard className={cn("gap-0 py-4", href && "transition hover:-translate-y-0.5 hover:border-brand-purple/40 hover:shadow-md")}>
      <CardContent className="px-4">
        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span>{label}</span>
          <span className={cn("grid size-8 place-items-center rounded-lg text-base", KPI_TONE[tone ?? "default"])}><Icon name={icon} /></span>
        </div>
        <div className="mt-2 text-3xl leading-none font-extrabold tracking-tight">{value}</div>
        {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </ShCard>
  );
  return href ? <Link href={href} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-brand-blue">{card}</Link> : card;
}

export function Card({ title, description, action, children, className, flush }: { title?: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <ShCard className={cn("gap-0 py-0", className)}>
      {title && (
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <CardTitle className="text-base font-bold">{title}</CardTitle>
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </CardHeader>
      )}
      <CardContent className={flush ? "p-0" : "p-4"}>{children}</CardContent>
    </ShCard>
  );
}

/** A label on the left and its value on the right, separated by a hairline. */
export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-2.5 text-sm last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}

export const ErrorBar = ({ children }: { children?: React.ReactNode }) =>
  children ? <Alert variant="destructive" className="mb-3 border-rose-200 bg-rose-50"><AlertDescription className="text-rose-700">{children}</AlertDescription></Alert> : null;

export const OkBar = ({ children }: { children?: React.ReactNode }) =>
  children ? <Alert className="mb-3 border-emerald-200 bg-emerald-50"><AlertDescription className="text-emerald-800">{children}</AlertDescription></Alert> : null;

export function Tabs({ base, param = "tab", tabs, current, counts, keep }: { base: string; param?: string; tabs: string[]; current: string; counts?: Record<string, number>; keep?: Record<string, string | undefined> }) {
  const extra = Object.entries(keep ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`);
  return (
    <nav className="mb-3 flex gap-1 overflow-x-auto border-b" role="tablist">
      {tabs.map((t, i) => {
        const on = t === current, n = counts?.[t];
        const qs = [...(i === 0 ? [] : [`${param}=${encodeURIComponent(t)}`]), ...extra].join("&");
        return (
          <Link key={t} href={qs ? `${base}?${qs}` : base} role="tab" aria-selected={on}
            className={cn("-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition-colors",
              on ? "border-brand-blue text-accent-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t}
            {n ? <span className={cn("grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold", on ? "bg-brand-blue text-white" : "bg-slate-100 text-slate-600")}>{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** A labelled form control. The label wraps the control, so clicking the text focuses it. */
export function Field({ label, hint, full, children }: { label: string; hint?: string; full?: boolean; children: React.ReactNode }) {
  return (
    <Label className={cn("grid content-start items-stretch gap-1.5 text-xs font-semibold", full && "sm:col-span-full")}>
      {label}{children}{hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
    </Label>
  );
}

/** An empty list says what to do next, not just that it is empty. */
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {children && <p className="max-w-md text-xs text-muted-foreground">{children}</p>}
    </div>
  );
}

/** A two-column grid for form fields: one column on a phone. */
export const FieldGrid = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("grid items-start gap-x-3 gap-y-4 sm:grid-cols-2", className)}>{children}</div>
);

/** Filters above a list: wraps onto a second line on small screens. */
export const FilterBar = ({ children }: { children: React.ReactNode }) => <div className="mb-3 flex flex-wrap items-center gap-2">{children}</div>;

/** Read-only details for a modal: label above value, two columns from sm up. */
export function Details({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0"><dt className="text-xs font-semibold text-muted-foreground">{k}</dt><dd className="mt-0.5 break-words text-sm">{v === "" || v == null ? "—" : v}</dd></div>
      ))}
    </dl>
  );
}
