import { z } from "zod";

export const CATEGORY_CODES = ["EVENTS", "SALES", "TRAFFIC", "WEATHER", "TRANSIT", "CIVIC", "SECURITY", "NEWS"] as const;
export const SEVERITIES = ["INFO", "LOW", "MODERATE", "HIGH", "CRITICAL"] as const;
export const PRIORITIES = ["P0", "P1", "P2", "P3"] as const;
export const SCOPES = ["CITYWIDE", "LOCALITY", "POI", "ROAD", "TRANSIT_ROUTE"] as const;
export const IMPACTS = ["INFO", "OPPORTUNITY", "DELAY", "RESTRICTED", "CLOSED", "UNSAFE"] as const;

const isTz = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };

export const evidenceSchema = z.object({
  issuer: z.string().min(1),
  url: z.string().url().refine((u) => /^https?:\/\//i.test(u), "http(s) only").optional(),
  reference: z.string().min(1).optional(),
  publishedAt: z.coerce.date().optional(),
  observedAt: z.coerce.date(),
  expiresAt: z.coerce.date().nullable().optional(),
}).refine((e) => e.url || e.reference, { message: "url or reference required" });

const windowSchema = z.object({ start: z.coerce.date(), end: z.coerce.date() })
  .refine((w) => w.start < w.end, "start must be before end");

const geoPoint = z.object({ type: z.literal("Point"), coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]) });

export const trafficDetails = z.object({
  roadIds: z.array(z.string()).min(1), direction: z.string().optional(),
  restriction: z.string().min(1), affectedVehicles: z.array(z.string()).optional(),
  alternateAccess: z.string().optional(),
});
export const genericDetails = z.record(z.string(), z.unknown());

export const commonContent = z.object({
  cityName: z.string().min(1),
  categoryCode: z.string().min(1).max(40), // any category defined in Settings; the database confirms it exists
  subtypeCode: z.string().min(1),
  title: z.string().min(1).max(70),
  /** An ID from outside, for example the ID column of an imported Excel sheet. Shown to staff only. */
  externalRef: z.string().max(60).optional(),
  flashText: z.string().min(1).max(150),
  description: z.string().min(1).max(1000),
  actionText: z.string().max(300).optional(),
  language: z.string().default("en-IN"),
  scope: z.enum(SCOPES),
  linkedLocationIds: z.array(z.string()).default([]),
  geometry: geoPoint.optional(),
  impact: z.enum(IMPACTS),
  travelImpact: z.boolean().default(false),
  incidentStart: z.coerce.date(),
  expectedEnd: z.coerce.date().nullable(),
  expectedEndReason: z.string().optional(),
  timezone: z.string().refine(isTz, "invalid IANA timezone"),
  windows: z.array(windowSchema).min(1).max(100),
  reviewDueAt: z.coerce.date(),
  severity: z.enum(SEVERITIES),
  priority: z.enum(PRIORITIES),
  audience: z.array(z.string()).default(["ALL"]),
  details: genericDetails.default({}),
  evidence: z.array(evidenceSchema).min(1),
  entryMode: z.enum(["MANUAL", "API", "HYBRID"]).default("MANUAL"),
  // Presentation + governance extras. Stored with the revision; internalNotes is staff-only and never in the public DTO.
  internalNotes: z.string().max(2000).optional(),
}).superRefine((c, ctx) => {
  if (c.scope !== "CITYWIDE" && c.linkedLocationIds.length === 0 && !c.geometry)
    ctx.addIssue({ code: "custom", path: ["linkedLocationIds"], message: "location required for non-citywide scope" });
  if (c.expectedEnd === null && !c.expectedEndReason)
    ctx.addIssue({ code: "custom", path: ["expectedEndReason"], message: "reason required when expected end unknown" });
  if (c.categoryCode === "TRAFFIC") {
    const r = trafficDetails.safeParse(c.details);
    if (!r.success) r.error.issues.forEach((i) => ctx.addIssue({ ...i, path: ["details", ...i.path] } as never));
  }
});

export const submitContent = commonContent;
export type RevisionContent = z.infer<typeof commonContent>;
