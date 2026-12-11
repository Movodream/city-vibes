export const TZ = "Asia/Kolkata";
export const cityName = (id: string) => (id === "AMR" ? "Amritsar" : id);
export const tzShort = (tz = TZ) => (tz === "Asia/Kolkata" ? "IST" : tz);

/** 24-hour clock time in the city timezone, e.g. "15:00". */
export function hm(d: Date | string | null | undefined, tz = TZ) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
}
export const hmz = (d: Date | string | null | undefined, tz = TZ) => (d ? `${hm(d, tz)} ${tzShort(tz)}` : "—");

export function dmy(d: Date | string | null | undefined, tz = TZ) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(new Date(d));
}
export const upper = (s?: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : "—");
