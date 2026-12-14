/** Parsing and mapping of NDMA SACHET Common Alerting Protocol (CAP 1.2) alerts. Pure functions: no network, no database. */

export interface FeedEntry { id: string; url: string; title: string; publishedAt: Date | null }

export interface CapAlert {
  identifier: string;      // e.g. IN-1796969834811036_36
  stem: string;            // IN-1796969834811036: stable across updates, used as the source event ID
  sender: string; sent: Date; status: string; msgType: string; scope: string;
  references: string[];    // identifiers this alert replaces
  language: string; category: string; event: string;
  urgency: string; severity: string; certainty: string;
  effective: Date | null; onset: Date | null; expires: Date | null;
  headline: string; description: string; instruction: string;
  areaDesc: string; lgdCodes: string[]; polygonUrl: string | null;
}

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, "&").trim();
const date = (s: string | undefined) => { if (!s) return null; const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d; };

/** The NDMA "RSS" address serves an HTML list of links, not RSS XML. Returns [] if the layout is not what we expect. */
export function parseFeedList(html: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  const re = /<a href="([^"]*FetchXMLFile\?identifier=(\d+))">([\s\S]*?)<\/a>\s*<\/dd>\s*<dt>[\s\S]*?<span class="comments">([^<]*)<\/span>/g;
  for (const m of html.matchAll(re)) out.push({ id: m[2]!, url: decode(m[1]!), title: decode(m[3]!), publishedAt: date(m[4]) });
  return out;
}

const one = (x: string, t: string) => decode((x.match(new RegExp(`<cap:${t}>([\\s\\S]*?)</cap:${t}>`)) ?? [])[1] ?? "");

export function parseCap(xml: string): CapAlert | null {
  const identifier = one(xml, "identifier");
  const sent = date(one(xml, "sent"));
  if (!identifier || !sent) return null;
  const lgd = [...xml.matchAll(/<cap:geocode>\s*<cap:valueName>LGD District Code<\/cap:valueName>\s*<cap:value>(\d+)<\/cap:value>/g)].map((m) => m[1]!);
  const polygonUrl = (xml.match(/Polygon URL<\/cap:valueName>\s*<cap:value>([^<]+)</) ?? [])[1] ?? null;
  return {
    identifier, stem: identifier.replace(/_\d+$/, ""), sender: one(xml, "sender"), sent,
    status: one(xml, "status"), msgType: one(xml, "msgType"), scope: one(xml, "scope"),
    references: one(xml, "references").split(/[\s,]+/).filter((r) => /^IN-/.test(r)),
    language: one(xml, "language"), category: one(xml, "category"), event: one(xml, "event"),
    urgency: one(xml, "urgency"), severity: one(xml, "severity"), certainty: one(xml, "certainty"),
    effective: date(one(xml, "effective")), onset: date(one(xml, "onset")), expires: date(one(xml, "expires")),
    headline: one(xml, "headline"), description: one(xml, "description"), instruction: one(xml, "instruction"),
    areaDesc: one(xml, "areaDesc"), lgdCodes: lgd, polygonUrl: polygonUrl ? decode(polygonUrl) : null,
  };
}

/** Ray casting over every <polygon> in a SACHET polygon file. Points are "lat,lon lat,lon ...". */
export function pointInPolygons(lat: number, lon: number, polygonXml: string): boolean {
  for (const m of polygonXml.matchAll(/<polygon>([\s\S]*?)<\/polygon>/g)) {
    const pts = m[1]!.trim().split(/\s+/).map((p) => p.split(",").map(Number) as [number, number]).filter((p) => p.length === 2 && p.every(Number.isFinite));
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [yi, xi] = pts[i]!, [yj, xj] = pts[j]!;
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

/** Events we turn into WEATHER drafts automatically. Anything else stays in the inbox for a person. */
const EVENT_SUBTYPE: [RegExp, string][] = [
  [/dense fog|fog/i, "Fog"],
  [/thunderstorm|lightning/i, "Thunderstorm"],
  [/heavy rain|very heavy rain|extremely heavy rain|moderate rain/i, "Heavy rain"],
  [/heat ?wave/i, "Heatwave"],
  [/flood/i, "Flooding"],
];
export const capSubtype = (event: string) => EVENT_SUBTYPE.find(([re]) => re.test(event))?.[1] ?? null;

const SEVERITY = { Extreme: "CRITICAL", Severe: "HIGH", Moderate: "MODERATE", Minor: "LOW" } as const;
const PRIORITY = { Extreme: "P1", Severe: "P2", Moderate: "P2", Minor: "P3" } as const;
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/** A draft WEATHER item from a CAP alert. Nothing here is published: a person still verifies and approves it. */
export function capToDraft(a: CapAlert, city: { code: string; name: string; tz: string }, capUrl: string, now: Date, freshnessMinutes: number): Record<string, unknown> | null {
  const sub = capSubtype(a.event);
  if (!sub || !a.expires || a.expires <= now) return null;
  const start = a.onset ?? a.effective ?? a.sent;
  const windowStart = a.effective && a.effective > start ? a.effective : start;
  const sev = SEVERITY[a.severity as keyof typeof SEVERITY] ?? "MODERATE";
  const review = new Date(Math.min(a.expires.getTime(), now.getTime() + freshnessMinutes * 60_000));
  return {
    cityName: city.code, categoryCode: "WEATHER", subtypeCode: sub.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, ""),
    title: clip(`${a.event} warning for ${city.name}`, 70),
    flashText: clip(a.headline || `${a.event} likely in ${city.name}`, 150),
    description: clip([a.description || a.headline, a.areaDesc && `Area: ${a.areaDesc}`].filter(Boolean).join(" "), 1000),
    actionText: clip(a.instruction, 300) || undefined, language: "en-IN",
    scope: "CITYWIDE", linkedLocationIds: [], impact: sev === "CRITICAL" || sev === "HIGH" ? "UNSAFE" : "DELAY", travelImpact: true,
    incidentStart: start, expectedEnd: a.expires, timezone: city.tz,
    windows: [{ start: windowStart < a.expires ? windowStart : start, end: a.expires }],
    reviewDueAt: review, severity: sev, priority: PRIORITY[a.severity as keyof typeof PRIORITY] ?? "P2", audience: ["ALL"],
    details: {
      warning_id: a.identifier, hazard_type: a.event, affected_district: a.areaDesc, source_warning_level: `${a.severity} · ${a.urgency} · ${a.certainty}`,
      observation_forecast_time: a.sent.toISOString(), source_expiry: a.expires.toISOString(), official_precautions: a.instruction,
    },
    evidence: [{ issuer: `NDMA SACHET / ${a.sender}`, url: capUrl, reference: a.identifier, observedAt: a.sent, expiresAt: a.expires }],
    entryMode: "API",
  };
}
