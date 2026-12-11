import { Icon } from "./icons";
import { Tag } from "./kit";
import { categoryName } from "@cv/domain";

export interface PulseData {
  category: string; state: "Upcoming" | "Ongoing"; title: string; flash: string; city: string; time?: string; action?: string; source?: string; preview?: boolean;
}

const hm = (d: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
const tzShort = (tz: string) => (tz === "Asia/Kolkata" ? "IST" : tz);

/** Build the card's data from stored content (staff preview) or from the public feed DTO. */
export function pulseFrom(c: Record<string, unknown>, now: Date, tz = "Asia/Kolkata", cityName = "Amritsar"): PulseData {
  type Win = { start: string | Date; end: string | Date };
  type Ev = { issuer?: string; observedAt?: string | Date };
  const w: Win[] = Array.isArray(c.windows) && c.windows[0] ? c.windows : [];
  const first = w[0], last = w[w.length - 1];
  const ev = (Array.isArray(c.evidence) ? c.evidence[0] : undefined) as Ev | undefined;
  const start = c.incidentStart ? new Date(c.incidentStart as string | Date) : null;
  return {
    category: c.categoryCode ? categoryName(String(c.categoryCode)) : "Category", state: start && now >= start ? "Ongoing" : "Upcoming",
    title: String(c.title ?? ""), flash: String(c.flashText ?? ""), city: cityName,
    time: first && last ? `${hm(new Date(first.start), tz)}–${hm(new Date(last.end), tz)} ${tzShort(tz)}` : undefined,
    action: c.actionText ? String(c.actionText) : undefined,
    source: ev?.issuer ? `Source: ${ev.issuer}${ev.observedAt ? ` · ${hm(new Date(ev.observedAt), tz)} ${tzShort(tz)}` : ""}` : undefined,
  };
}

export function PulseCard({ d }: { d: PulseData }) {
  return (
    <div className="pulsecard">
      <div className="pulsehead"><span className="cat">{d.category}</span><Tag tone={d.state === "Ongoing" ? "green" : "orange"}>{d.state}</Tag></div>
      <h3>{d.title || "Headline appears here"}</h3>
      <p>{d.flash || "The short summary people read first."}</p>
      <div className="where"><Icon name="location" />{d.city}{d.time ? ` · ${d.time}` : ""}</div>
      {d.action && <div className="actiontext">{d.action}</div>}
      {d.source && <div className="src">{d.source}</div>}
    </div>
  );
}
