import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: MySql2Database<typeof schema> | null = null;
let _pool: mysql.Pool | null = null;
let _initPromise: Promise<MySql2Database<typeof schema> | null> | null = null;

export async function getDb(): Promise<MySql2Database<typeof schema> | null> {
  if (_db) return _db;
  if (!ENV.databaseUrl) return null;
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    try {
      _pool = mysql.createPool({
        uri: ENV.databaseUrl,
        connectionLimit: 20,
      });
      _db = drizzle(_pool as any, { schema, mode: "default" }) as any;
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
      _pool = null;
    }
    return _db;
  })();

  return _initPromise;
}

const PING_TIMEOUT_MS = 5_000;
const PING_REUSE_MS = 5_000;
let _ping: { at: number; result: Promise<boolean> } | null = null;

async function ping(): Promise<boolean> {
  await getDb();
  if (!_pool) return false;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), PING_TIMEOUT_MS);
  });
  try {
    await Promise.race([_pool.query("SELECT 1"), timeout]);
    return true;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    console.error("[Health] database check failed:", e.code ?? e.message ?? "unknown error");
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the database answers a query now. The answer is reused for 5 seconds, so a flood of checks is not a flood of queries. */
export function databaseAnswers(now = Date.now()): Promise<boolean> {
  if (!_ping || now - _ping.at >= PING_REUSE_MS) _ping = { at: now, result: ping() };
  return _ping.result;
}

export function requireDb(): MySql2Database<typeof schema> {
  if (!_db) {
    throw new Error("Database not initialized");
  }
  return _db;
}
