export type Role = "RESEARCHER" | "VERIFIER" | "APPROVER" | "CITY_MANAGER" | "SUPER_ADMIN" | "ANALYST";
export type Action = "create" | "edit" | "submit" | "verify" | "return" | "approve" | "reject" | "pause" | "resume" | "resolve" | "withdraw";
export type ApprovalState = "DRAFT" | "REVIEW" | "APPROVED" | "REJECTED" | "RETURNED";

const PERMS: Record<Role, Action[]> = {
  RESEARCHER: ["create", "edit", "submit"],
  VERIFIER: ["verify", "return"],
  APPROVER: ["approve", "reject", "resolve", "pause", "resume", "return"],
  CITY_MANAGER: ["pause", "resume", "return"],
  SUPER_ADMIN: ["create", "edit", "submit", "verify", "return", "approve", "reject", "pause", "resume", "resolve", "withdraw"],
  ANALYST: [],
};

export const can = (role: Role, action: Action) => PERMS[role].includes(action);

export class TransitionError extends Error {}

const NEXT: Partial<Record<ApprovalState, Partial<Record<Action, ApprovalState>>>> = {
  DRAFT: { submit: "REVIEW" },
  RETURNED: { submit: "REVIEW" },
  REVIEW: { return: "RETURNED", reject: "REJECTED", approve: "APPROVED" },
};

export function nextApprovalState(from: ApprovalState, action: Action): ApprovalState {
  const to = NEXT[from]?.[action];
  if (!to) throw new TransitionError(`Cannot ${action} from ${from}`);
  return to;
}

export interface ApproveCtx { actorId: string; makerId: string; highRisk: boolean; verified: boolean }
export function assertCanApprove(c: ApproveCtx) {
  if (!c.verified) throw new TransitionError("Revision is not verified");
  if (c.highRisk && c.actorId === c.makerId) throw new TransitionError("Maker cannot approve own high-risk item");
}

/** High-risk items need a second person to approve (the maker cannot self-approve). */
export function isHighRisk(c: { priority?: string; severity?: string; categoryCode?: string }, policy?: { verification: string }): boolean {
  return c.priority === "P0" || c.priority === "P1" || c.severity === "HIGH" || c.severity === "CRITICAL" || c.categoryCode === "SECURITY" || policy?.verification === "STRICT";
}
