import type { Db } from "mongodb";
import { ensureMonitoringIndexes } from "./monitoring";
import { ensureIngestIndexes } from "./ingest";

/** Idempotent: safe to run on every deploy. */
export async function ensureIndexes(db: Db) {
  const c = (n: string) => db.collection(n);
  await Promise.all([
    c("users").createIndex({ email: 1 }, { unique: true }),
    c("emergency_controls").createIndex({ liftedAt: 1, createdAt: -1 }),
    c("cities").createIndex({ name: 1 }, { unique: true }),
    c("catalog_categories").createIndex({ code: 1 }, { unique: true }),
    c("import_records").createIndex({ key: 1 }, { unique: true }),
    c("city_vibe_items").createIndex({ publicId: 1 }, { unique: true }),
    c("city_vibe_items").createIndex({ cityName: 1, updatedAt: -1, _id: -1 }),
    c("city_vibe_items").createIndex({ "liveControl.nextActionAt": 1 }),
    c("city_vibe_items").createIndex({ "liveControl.reviewDueAt": 1 }),
    c("city_vibe_revisions").createIndex({ itemId: 1, revisionNo: 1 }, { unique: true }),
    c("city_vibe_revisions").createIndex({ approvalState: 1, "content.cityName": 1 }),
    c("city_vibe_items").createIndex({ cityName: 1, _id: -1 }),
    c("city_vibe_items").createIndex({ cityName: 1, categoryCode: 1 }),
    c("city_vibe_items").createIndex({ cityName: 1, publishedRevisionId: 1, "liveControl.withdrawn": 1, "liveControl.paused": 1 }),
    c("category_policies").createIndex({ categoryCode: 1 }, { unique: true }),
    c("monitoring_logs").createIndex({ assignmentId: 1, localDate: 1, shiftId: 1 }, { unique: true }),
    c("outbox_events").createIndex({ eventKey: 1 }, { unique: true }),
    c("outbox_events").createIndex({ state: 1, dueAt: 1 }),
    c("outbox_events").createIndex({ leaseUntil: 1 }),
    c("audit_logs").createIndex({ itemId: 1, createdAt: -1 }),
    c("audit_logs").createIndex({ createdAt: -1 }),
    c("audit_logs").createIndex({ action: 1, createdAt: -1 }),
    ensureMonitoringIndexes(db),
    ensureIngestIndexes(db),
  ]);
}
