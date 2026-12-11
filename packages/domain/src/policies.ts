import { z } from "zod";

/**
 * Per-category policy: how a category looks, when it must end, how strictly it is verified and how urgent it is by default.
 * Defaults live here; edits are stored in `category_policies` and merged over these.
 */
export const ICON_KEYS = ["events", "sales", "traffic", "weather", "transit", "civic", "security", "news", "alert", "location", "monitoring", "items"] as const;
export type PolicyIcon = (typeof ICON_KEYS)[number];

/** What decides when an item of this category stops being shown. */
export const EXPIRY_POLICIES = {
  EVENT_END: "Event end time",
  OFFER_VALIDITY: "Offer validity end",
  SOURCE_EXPIRY: "Official source expiry",
  REVIEW_DEADLINE: "Review deadline and explicit incident status",
} as const;
export type ExpiryPolicy = keyof typeof EXPIRY_POLICIES;

export const VERIFICATION_LEVELS = { STANDARD: "Standard", STRICT: "Strict: a second person must approve" } as const;
export type VerificationLevel = keyof typeof VERIFICATION_LEVELS;

export const URGENCY_LEVELS = ["P0", "P1", "P2", "P3"] as const;

export const policySchema = z.object({
  categoryCode: z.string().min(1),
  icon: z.enum(ICON_KEYS),
  expiry: z.enum(Object.keys(EXPIRY_POLICIES) as [ExpiryPolicy, ...ExpiryPolicy[]]),
  verification: z.enum(["STANDARD", "STRICT"]),
  urgency: z.enum(URGENCY_LEVELS),
  /** How long a verification stays fresh, and the default review deadline for new items. */
  freshnessMinutes: z.number().int().min(5).max(7 * 24 * 60),
});
export type CategoryPolicy = z.infer<typeof policySchema>;

const P = (categoryCode: string, icon: PolicyIcon, expiry: ExpiryPolicy, verification: VerificationLevel, urgency: CategoryPolicy["urgency"], freshnessMinutes: number): CategoryPolicy =>
  ({ categoryCode, icon, expiry, verification, urgency, freshnessMinutes });

export const DEFAULT_POLICIES: CategoryPolicy[] = [
  P("EVENTS", "events", "EVENT_END", "STANDARD", "P3", 240),
  P("SALES", "sales", "OFFER_VALIDITY", "STANDARD", "P3", 1440),
  P("TRAFFIC", "traffic", "REVIEW_DEADLINE", "STANDARD", "P2", 30),
  P("WEATHER", "weather", "SOURCE_EXPIRY", "STANDARD", "P2", 360),
  P("TRANSIT", "transit", "REVIEW_DEADLINE", "STANDARD", "P2", 30),
  P("CIVIC", "civic", "REVIEW_DEADLINE", "STRICT", "P1", 120),
  P("SECURITY", "security", "REVIEW_DEADLINE", "STRICT", "P1", 60),
  P("NEWS", "news", "REVIEW_DEADLINE", "STANDARD", "P2", 240),
];
export const defaultPolicy = (code: string): CategoryPolicy =>
  DEFAULT_POLICIES.find((p) => p.categoryCode === code) ?? P(code, "items", "REVIEW_DEADLINE", "STANDARD", "P3", 240);

/** Fields a category's expiry policy requires before an item can be submitted. Keys match the editor's field names. */
export function policyIssues(c: { expectedEnd?: Date | null; reviewDueAt?: Date; evidence?: { expiresAt?: Date | null }[] }, policy: CategoryPolicy): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if ((policy.expiry === "EVENT_END" || policy.expiry === "OFFER_VALIDITY") && !c.expectedEnd)
    out.expectedEnd = [policy.expiry === "OFFER_VALIDITY" ? "This category ends at the offer validity end; set the expected end" : "This category ends at the event end; set the expected end"];
  if (policy.expiry === "SOURCE_EXPIRY" && !(c.evidence ?? []).some((e) => e.expiresAt))
    out["evidence.expiresAt"] = ["This category follows the official source expiry; enter when the source warning expires"];
  return out;
}
