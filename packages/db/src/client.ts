import { MongoClient, type Db } from "mongodb";
import { getEnv } from "@cv/config";

const g = globalThis as unknown as { __cvMongo?: Promise<MongoClient> };

export function getClient(): Promise<MongoClient> {
  if (!g.__cvMongo) {
    g.__cvMongo = new MongoClient(getEnv().MONGODB_URI, {
      retryWrites: true, w: "majority", appName: "izhinga-city-vibe",
      maxPoolSize: Number(process.env.MONGODB_MAX_POOL ?? 20), minPoolSize: 2, maxIdleTimeMS: 60_000,
      serverSelectionTimeoutMS: 5_000, connectTimeoutMS: 8_000, socketTimeoutMS: 30_000,
    }).connect();
  }
  return g.__cvMongo;
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(getEnv().MONGODB_DB);
}
