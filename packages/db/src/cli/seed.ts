import { getEnv } from "@cv/config";
import { getDb, getClient } from "../client";
import { ensureIndexes } from "../indexes";
import { hashPassword } from "../password";
import { seedPolicies } from "../policies";
import { seedFeedSources } from "../ingest";

const db = await getDb();
await ensureIndexes(db);
const now = new Date();

// The go-live cities. Re-running the seed only fills in what is missing; it never overwrites edits.
const GO_LIVE = [
  { code: "MUM", name: "Mumbai", state: "Maharashtra", lat: 19.076, lon: 72.8777 },
  { code: "DEL", name: "Delhi", state: "Delhi", lat: 28.6139, lon: 77.209 },
  { code: "BLR", name: "Bengaluru", state: "Karnataka", lat: 12.9716, lon: 77.5946 },
  { code: "CHE", name: "Chennai", state: "Tamil Nadu", lat: 13.0827, lon: 80.2707 },
  { code: "HYD", name: "Hyderabad", state: "Telangana", lat: 17.385, lon: 78.4867 },
  { code: "PUN", name: "Pune", state: "Maharashtra", lat: 18.5204, lon: 73.8567 },
  { code: "AMR", name: "Amritsar", state: "Punjab", lat: 31.634, lon: 74.8723 },
  { code: "JAI", name: "Jaipur", state: "Rajasthan", lat: 26.9124, lon: 75.7873 },
  { code: "UDR", name: "Udaipur", state: "Rajasthan", lat: 24.5854, lon: 73.7125 },
  { code: "GOA", name: "Goa", state: "Goa", lat: 15.4909, lon: 73.8278 },
  { code: "AMD", name: "Ahmedabad", state: "Gujarat", lat: 23.0225, lon: 72.5714 },
];
for (const c of GO_LIVE) {
  await db.collection("cities").updateOne({ code: c.code }, { $setOnInsert: { ...c, country: "IN", timezone: "Asia/Kolkata", createdAt: now } }, { upsert: true });
}
const codes = GO_LIVE.map((c) => c.code);

await seedPolicies(db, now);
await seedFeedSources(db, now);
// Every go-live city is watched by the automated weather source. Staff are never limited to a list of cities (an empty list means all of them).
await db.collection("feed_sources").updateMany({}, { $addToSet: { cityIds: { $each: codes } } });
console.log(`cities ensured: ${codes.length}`);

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
