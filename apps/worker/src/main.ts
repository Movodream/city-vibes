import pino from "pino";
import { getEnv } from "@cv/config";
import { getDb, getClient, claimDueItems, reconcileItem, claimOutbox, completeOutbox, failOutbox, pollDueSources } from "@cv/db";

const env = getEnv();
const log = pino({ level: env.LOG_LEVEL });
const LEASE_MS = 60_000;
let stopping = false;

/** Effects for outbox events. Keep idempotent: events can be delivered more than once. */
async function handleEvent(type: string, ev: Record<string, unknown>) {
  switch (type) {
    case "PUBLISHED": case "PAUSE": case "RESUME": case "RESOLVE": case "WITHDRAW":
      // MVP has no feed cache; the feed re-checks eligibility on every request.
      log.info({ type, itemId: String(ev.itemId) }, "state change processed");
      return;
    case "VERIFY_REMINDER":
      log.warn({ itemId: String(ev.itemId), revisionId: String(ev.revisionId) }, "verification/review overdue");
      return;
    default:
      throw new Error(`Unknown outbox event type: ${type}`);
  }
}

async function tick() {
  const db = await getDb();
  const now = new Date();

  try {
    const polled = await pollDueSources(db, now);
    for (const [k, r] of Object.entries(polled)) log.info({ source: k, ...r }, "source polled");
  } catch (err) { log.error({ err }, "source poll failed"); }

  const due = await claimDueItems(db, now, LEASE_MS);
  for (const item of due) {
    try { await reconcileItem(db, item, now); }
    catch (err) { log.error({ err, itemId: String(item._id) }, "reconcile failed"); }
  }

  const events = await claimOutbox(db, now, LEASE_MS);
  for (const ev of events) {
    try { await handleEvent(String(ev.type), ev); await completeOutbox(db, ev._id, new Date()); }
    catch (err) { log.error({ err, eventKey: ev.eventKey }, "outbox event failed"); await failOutbox(db, ev._id, Number(ev.attempts), String(err), new Date()); }
  }

  await db.collection("worker_heartbeat").updateOne({ _id: "main" as never }, { $set: { at: new Date(), due: due.length, events: events.length } }, { upsert: true });
  if (due.length || events.length) log.info({ due: due.length, events: events.length }, "tick");
}

async function loop() {
  log.info({ pollMs: env.WORKER_POLL_MS }, "worker started");
  while (!stopping) {
    try { await tick(); } catch (err) { log.error({ err }, "tick failed"); }
    await new Promise((r) => setTimeout(r, env.WORKER_POLL_MS));
  }
  await (await getClient()).close();
  log.info("worker stopped");
}

for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stopping = true; });
await loop();
