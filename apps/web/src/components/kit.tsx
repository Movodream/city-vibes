import Link from "next/link";
import { Icon, type IconName } from "./icons";
import { Badge } from "./ui/badge";
import { Card as ShCard, CardContent, CardHeader, CardTitle } from "./ui/card";
import { cn } from "@/lib/utils";

export type TagTone = "green" | "orange" | "red" | "blue" | "purple" | "gray" | "pink";

const TONES: Record<TagTone, string> = {
  green: "bg-[#e6f7ee] text-[#18784f]", orange: "bg-[#fff1dc] text-[#a85e15]", red: "bg-[#ffecef] text-[#b62c42]",
  blue: "bg-[#e7f3ff] text-[#1678c4]", purple: "bg-[#f0ebff] text-[#6d4acf]", pink: "bg-[#ffe8f6] text-[#c01a8a]", gray: "bg-[#eef1f6] text-[#637087]",
};

export function Tag({ tone = "gray", children }: { tone?: TagTone; children: React.ReactNode }) {
  return (
    <Badge variant="secondary" className={cn("gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold", TONES[tone])}>
      <span className="size-1.5 rounded-full bg-current" />{children}
    </Badge>
  );
}

export function PageHead({ title, actions }: { title: string; actions?: React.ReactNode }) {
  return (
    <div className="pagehead">
      <div>
        <h1>{title}</h1>
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

const KPI_TONE = { purple: "bg-[#f0ebff] text-[#7c5cff]", orange: "bg-[#ffe8f6] text-[#fd29ba]", green: "bg-[#e6f7ee] text-[#15805c]", default: "bg-[#e5f3ff] text-[#1199ff]" };

export function Kpi({ label, value, sub, icon, tone }: { label: string; value: React.ReactNode; sub?: string; icon: IconName; tone?: "purple" | "orange" | "green" }) {
  return (
    <ShCard className="kpi gap-0 py-5">
      <CardContent className="px-5">
        <div className="flex items-center justify-between text-[12px] font-semibold text-[#68758a]">
          <span>{label}</span>
          <span className={cn("grid size-9 place-items-center rounded-xl text-base", KPI_TONE[tone ?? "default"])}><Icon name={icon} /></span>
        </div>
        <div className="mt-3 text-[32px] font-extrabold leading-none tracking-tight">{value}</div>
        {sub && <div className="mt-2 text-[11.5px] text-[#68758a]">{sub}</div>}
      </CardContent>
    </ShCard>
  );
}

export function Card({ title, action, children, className }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <ShCard className={cn("gap-0 py-0", className)}>
      {title && (
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-[#eef1f6] px-5 py-3.5">
          <CardTitle className="text-[15px] font-bold tracking-tight">{title}</CardTitle>
          {action && <div className="shrink-0">{action}</div>}
        </CardHeader>
      )}
      <CardContent className="p-5">{children}</CardContent>
    </ShCard>
  );
}

export const ErrorBar = ({ children }: { children?: React.ReactNode }) => (children ? <div role="alert" className="errorbar">{children}</div> : null);
export const OkBar = ({ children }: { children?: React.ReactNode }) => (children ? <div role="status" className="okbar">{children}</div> : null);

export function Tabs({ base, param = "tab", tabs, current }: { base: string; param?: string; tabs: string[]; current: string }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t, i) => (
        <Link key={t} href={i === 0 ? base : `${base}?${param}=${encodeURIComponent(t)}`} role="tab" aria-selected={t === current} className={t === current ? "active" : ""}>{t}</Link>
      ))}
    </div>
  );
}

export function Field({ label, hint, full, children }: { label: string; hint?: string; full?: boolean; children: React.ReactNode }) {
  return <label className={full ? "full" : undefined}>{label}{children}{hint && <span className="hint">{hint}</span>}</label>;
}

export function Empty({ title }: { title: string; children?: React.ReactNode }) {
  return <div className="empty">{title}</div>;
}
