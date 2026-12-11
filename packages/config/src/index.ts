import { z } from "zod";

const schema = z.object({
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required (see .env.example)"),
  MONGODB_DB: z.string().default("izhinga_citypulse"),
  AUTH_SECRET: z.string().min(16).optional(),
  APP_ORIGIN: z.string().url().default("http://localhost:3000"),
  WORKER_POLL_MS: z.coerce.number().int().min(1000).default(30000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(10).optional(),
});
export type Env = z.infer<typeof schema>;

let cached: Env | undefined;
export function getEnv(): Env {
  if (cached) return cached;
  const r = schema.safeParse(process.env);
  if (!r.success) {
    throw new Error("Invalid environment: " + r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  cached = r.data;
  return cached;
}
