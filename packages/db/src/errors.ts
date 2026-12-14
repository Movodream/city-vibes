import type { Role } from "@cv/domain";

export class ConflictError extends Error {}
export class ForbiddenError extends Error {}
export class NotFoundError extends Error {}
export class ValidationFailed extends Error {
  constructor(public fieldErrors: Record<string, string[]>) { super("VALIDATION_ERROR"); }
}

export interface Actor { id: string; role: Role; cityNames: string[] }
