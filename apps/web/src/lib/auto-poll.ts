import "server-only";
import { getDb, pollDueSources } from "@cv/db";

let last = 0;
/**
 * Safety net for when the background worker is not running: official alert feeds are still read
 * whenever staff use the app. Runs after the page is sent, at most once a minute per server,
 * and only touches sources that are actually due (the same lease the worker uses prevents double reads).
 */
export async function pollIfWorkerDown() {
  if (Date.now() - last < 60_000) return;
  last = Date.now();
  try {
    const db = await getDb();
    const hb = await db.collection<{ _id: string; at: Date }>("worker_heartbeat").findOne({ _id: "main" });
    if (hb && Date.now() - hb.at.getTime() < 120_000) return; // the worker is doing it
    await pollDueSources(db);
  } catch (e) { console.error("background poll failed", (e as Error).message); }
}
