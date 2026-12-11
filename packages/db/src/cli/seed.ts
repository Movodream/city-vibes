import { getEnv } from "@cv/config";
import { getDb, getClient } from "../client";
import { ensureIndexes } from "../indexes";
import { hashPassword } from "../password";
import { seedPolicies } from "../policies";
import { seedFeedSources } from "../ingest";
import { CATALOG } from "@cv/domain";

const db = await getDb();
await ensureIndexes(db);
const now = new Date();

await db.collection("cities").updateOne(
  { code: "AMR" },
  { $set: { lat: 31.634, lon: 74.8723 }, $setOnInsert: { code: "AMR", name: "Amritsar", state: "Punjab", country: "IN", timezone: "Asia/Kolkata", createdAt: now } },
  { upsert: true },
);

for (const { code, name } of CATALOG) {
  await db.collection("categories").updateOne({ code }, { $set: { name }, $setOnInsert: { code, active: true } }, { upsert: true });
}
await seedPolicies(db, now);
await seedFeedSources(db, now);

const env = getEnv();
if (env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD) {
  const email = env.SEED_ADMIN_EMAIL.toLowerCase();
  await db.collection("users").updateOne(
    { email },
    { $setOnInsert: { email, name: "Super Admin", role: "SUPER_ADMIN", cityIds: [], active: true, passwordHash: await hashPassword(env.SEED_ADMIN_PASSWORD), createdAt: now } },
    { upsert: true },
  );
  console.log("super admin ensured:", email);
} else {
  console.log("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set; no admin created");
}
console.log("seed complete");
await (await getClient()).close();
