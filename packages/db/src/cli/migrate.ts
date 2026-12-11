import { getDb, getClient } from "../client";
import { ensureIndexes } from "../indexes";

const db = await getDb();
await ensureIndexes(db);
console.log("indexes ensured on", db.databaseName);
await (await getClient()).close();
