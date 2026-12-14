/** Categories and subtypes from the City Vibe structure document (section 2). */
export const CATALOG: { code: string; name: string; subtypes: string[] }[] = [
  { code: "EVENTS", name: "Live Events", subtypes: ["Concert happening now", "Match in progress", "Cultural activity", "Live performance", "Public gathering"] },
  { code: "SALES", name: "Active Sales & Offers", subtypes: ["Mall sale", "Flash sale", "Shopping festival", "Market discount", "Limited-time offer"] },
  { code: "TRAFFIC", name: "Traffic & Road", subtypes: ["Congestion", "Road closure", "Diversion", "Accident", "VIP movement", "Parking restriction"] },
  { code: "WEATHER", name: "Weather & Environment", subtypes: ["Heavy rain", "Thunderstorm", "Heatwave", "Fog", "Flooding", "Air-quality alert"] },
  { code: "TRANSIT", name: "Transit & Travel", subtypes: ["Airport shutdown", "Flight disruption", "Railway delay", "Metro shutdown", "Bus strike", "Transport suspension"] },
  { code: "CIVIC", name: "Civic & Public Advisory", subtypes: ["Dry day", "Government closure", "Public holiday restriction", "Curfew", "Lockdown", "Police advisory"] },
  { code: "SECURITY", name: "Security & Public Order", subtypes: ["Protest", "Bandh call", "Strike", "Unrest", "Riot", "Large gathering", "Restricted zone"] },
  { code: "NEWS", name: "Important City News", subtypes: ["Major local development", "Infrastructure failure", "Utility shutdown", "Emergency announcement"] },
];

/** Names of categories added or renamed in Settings. Filled once per request by the web app, so labels everywhere use the current name. */
let registry = new Map<string, string>();
export const registerCategoryNames = (m: Map<string, string>) => { registry = m; };
export const categoryName = (code: string) => registry.get(code) ?? CATALOG.find((c) => c.code === code)?.name ?? code;
