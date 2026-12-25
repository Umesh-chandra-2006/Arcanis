// Spark: the hard currency (Master Doc 22, Build Plan 6). Every Spark operation
// goes through this module. The ledger is append-only: amounts never change,
// only status moves pending -> committed or pending -> reversed.
import { nanoid } from "nanoid";
import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { requireDb } from "./db";
import { p0DeviceGrants, p0SparkLedger, p0Users, type Phase0SparkLedgerEntry } from "../drizzle/schema";
import { SPARK } from "../shared/constants";

type Db = ReturnType<typeof requireDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type EntryType = Phase0SparkLedgerEntry["type"];

/** A creation that has neither committed nor refunded after this long crashed. */
export const STALE_RESERVATION_MS = 10 * 60 * 1000;

function isDuplicateKey(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

async function balanceIn(tx: Tx | Db, userId: number): Promise<number> {
  const [row] = await tx
    .select({ total: sql<string | null>`SUM(${p0SparkLedger.amount})` })
    .from(p0SparkLedger)
    .where(and(eq(p0SparkLedger.userId, userId), ne(p0SparkLedger.status, "reversed")));
  return Number(row?.total ?? 0);
}

/**
 * Every Spark transaction runs at READ COMMITTED: after the user's row lock is
 * taken, balance reads must see spends committed by the transaction that held
 * the lock before. (TiDB's REPEATABLE READ fixes the snapshot at BEGIN, which
 * let parallel reserves overspend.)
 */
export function sparkTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return requireDb().transaction(fn, { isolationLevel: "read committed" });
}

/** Serializes Spark operations per user. */
async function lockUser(tx: Tx, userId: number): Promise<{ createdAt: Date } | null> {
  const [user] = await tx
    .select({ createdAt: p0Users.createdAt })
    .from(p0Users)
    .where(eq(p0Users.id, userId))
    .for("update");
  return user ?? null;
}

async function insertEntry(
  tx: Tx | Db,
  entry: {
    userId: number;
    amount: number;
    type: EntryType;
    status: "pending" | "committed";
    refId?: string | null;
    idempotencyKey?: string | null;
    note?: string | null;
  }
): Promise<string> {
  const id = nanoid(36);
  await tx.insert(p0SparkLedger).values({
    id,
    userId: entry.userId,
    amount: entry.amount,
    type: entry.type,
    status: entry.status,
    refId: entry.refId ?? null,
    idempotencyKey: entry.idempotencyKey ?? null,
    note: entry.note ?? null,
  });
  return id;
}

/** Monday 00:00 UTC of the week containing `now`. */
export function weekStartUtc(now: Date): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay(); // 0 = Sunday
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  return d;
}

/** Weekly allowance after the cap: never raises a balance above the rollover cap. */
export function weeklyGrantAmount(balance: number): number {
  return Math.max(0, Math.min(SPARK.weeklyAllowance, SPARK.rolloverCap - balance));
}

/**
 * Grants this week's free allowance once, lazily, from the week after signup.
 * Safe under concurrency: the idempotency key is unique.
 */
async function applyWeeklyAllowance(tx: Tx, userId: number, userCreatedAt: Date, now: Date): Promise<void> {
  const weekStart = weekStartUtc(now);
  if (userCreatedAt.getTime() >= weekStart.getTime()) return;
  const key = `weekly:${userId}:${weekStart.toISOString().slice(0, 10)}`;
  const [existing] = await tx
    .select({ id: p0SparkLedger.id })
    .from(p0SparkLedger)
    .where(eq(p0SparkLedger.idempotencyKey, key))
    .limit(1);
  if (existing) return;
  const amount = weeklyGrantAmount(await balanceIn(tx, userId));
  // A zero-amount row still marks the week as handled.
  try {
    await insertEntry(tx, { userId, amount, type: "grant_weekly_allowance", status: "committed", idempotencyKey: key });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
}

export interface SparkBalance {
  balance: number;
  totalEarned: number;
  totalSpent: number;
}

/** Gives back a spend left pending by a run that crashed or was cut off by a restart. */
async function releaseStaleSpends(tx: Tx, userId: number, now: Date): Promise<void> {
  await tx
    .update(p0SparkLedger)
    .set({ status: "reversed", note: "stale reservation released", updatedAt: sql`CURRENT_TIMESTAMP(3)` })
    .where(
      and(
        eq(p0SparkLedger.userId, userId),
        eq(p0SparkLedger.status, "pending"),
        eq(p0SparkLedger.type, "spend_creation"),
        lt(p0SparkLedger.createdAt, new Date(now.getTime() - STALE_RESERVATION_MS))
      )
    );
}

/**
 * Current balance; grants the weekly allowance first if it is due. A stale spend
 * is released here too, not only by the next reserve: a player whose last Spark
 * was in a run cut off by a restart sees 0, the Lab closes its Forge button at 0,
 * and so the reserve that would have given it back could never happen.
 */
export async function getSparkBalance(userId: number, now = new Date()): Promise<SparkBalance> {
  const db = requireDb();
  await sparkTx(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user) return;
    await releaseStaleSpends(tx, userId, now);
    await applyWeeklyAllowance(tx, userId, user.createdAt, now);
  });
  const rows = await db
    .select({ amount: p0SparkLedger.amount, status: p0SparkLedger.status })
    .from(p0SparkLedger)
    .where(eq(p0SparkLedger.userId, userId));
  let balance = 0;
  let totalEarned = 0;
  let totalSpent = 0;
  for (const r of rows) {
    if (r.status === "reversed") continue;
    balance += r.amount;
    if (r.amount > 0) totalEarned += r.amount;
    else totalSpent -= r.amount;
  }
  return { balance, totalEarned, totalSpent };
}

export type ReserveResult =
  | { ok: true; entryId: string; balance: number }
  | { ok: false; reason: "insufficient_funds" | "no_user"; balance: number };

/**
 * Reserves the creation cost before any generation runs. One transaction holds
 * the user's row lock, so concurrent reserves can never overspend.
 */
export async function reserveSpark(userId: number, runId: string, now = new Date()): Promise<ReserveResult> {
  return sparkTx(async (tx) => {
    const user = await lockUser(tx, userId);
    if (!user) return { ok: false, reason: "no_user", balance: 0 };
    await applyWeeklyAllowance(tx, userId, user.createdAt, now);
    // A spend left pending by a crashed run is released, never kept.
    await releaseStaleSpends(tx, userId, now);
    const balance = await balanceIn(tx, userId);
    if (balance < SPARK.creationCost) return { ok: false, reason: "insufficient_funds", balance };
    const entryId = await insertEntry(tx, {
      userId,
      amount: -SPARK.creationCost,
      type: "spend_creation",
      status: "pending",
      refId: runId,
    });
    return { ok: true, entryId, balance: balance - SPARK.creationCost };
  });
}

/** Commits a reserved spend. Returns false if it was not pending. Pass a transaction to commit it together with what it pays for. */
export async function commitSpark(entryId: string, db: Tx | Db = requireDb()): Promise<boolean> {
  const [result] = await db
    .update(p0SparkLedger)
    .set({ status: "committed", updatedAt: sql`CURRENT_TIMESTAMP(3)` })
    .where(and(eq(p0SparkLedger.id, entryId), eq(p0SparkLedger.status, "pending"), eq(p0SparkLedger.type, "spend_creation")));
  return (result as { affectedRows?: number }).affectedRows === 1;
}

/**
 * Refunds a reserved spend by reversing it. A conditional update, so only one
 * of any number of concurrent refunds can succeed. Returns true if this call
 * refunded.
 */
export async function refundSpark(entryId: string): Promise<boolean> {
  const db = requireDb();
  const [result] = await db
    .update(p0SparkLedger)
    .set({ status: "reversed", updatedAt: sql`CURRENT_TIMESTAMP(3)` })
    .where(and(eq(p0SparkLedger.id, entryId), eq(p0SparkLedger.status, "pending"), eq(p0SparkLedger.type, "spend_creation")));
  return (result as { affectedRows?: number }).affectedRows === 1;
}

/** IPv4 /24 or IPv6 /48, so a grant check survives small IP changes. */
export function ipPrefix(ip: string | undefined | null): string | null {
  if (!ip) return null;
  const clean = ip.replace(/^::ffff:/, "");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(clean)) return clean.split(".").slice(0, 3).join(".");
  if (clean.includes(":")) return clean.split(":").slice(0, 3).join(":");
  return clean;
}

export interface DeviceSignals {
  /** Server-issued long-lived httpOnly cookie. */
  deviceId: string | null;
  /** Client-computed browser fingerprint hash (forgeable; only used together with the IP prefix). */
  fingerprint: string | null;
  ip: string | null;
}

/**
 * How many accounts one browser signature may start with free Spark on one
 * network. Not one: a signature is not a person. Every iPhone of a model sends
 * the same one, and so do Android phones of a model (Chrome no longer tells
 * their name), so on a campus or hostel network the second friend to sign up
 * was told "You're out of Spark" on the first screen, and the invite that
 * brought them was refused as the inviter's own device. The device cookie is
 * still strictly once, and every account needs its own emailed code.
 * A launch setting (Master Doc v7.12): review it after the first 25 players.
 */
export const GRANTS_PER_SIGNATURE = 10;

/**
 * First free Spark grant, once per device (CLAUDE.md "Identity", F7). Denied
 * when the device cookie is missing or already granted, or when too many
 * accounts with the same signature were granted from the same network.
 */
export async function grantSignupSpark(
  userId: number,
  device: DeviceSignals
): Promise<{ granted: boolean; reason?: "no_device" | "device_used" | "already_granted" }> {
  if (!device.deviceId) return { granted: false, reason: "no_device" };
  const prefix = ipPrefix(device.ip);
  const didKey = `did:${device.deviceId}`;
  const signature = device.fingerprint && prefix ? `fp:${device.fingerprint}:${prefix}` : null;
  // The first place keeps the plain key, which rows from before this rule hold.
  const places = signature ? Array.from({ length: GRANTS_PER_SIGNATURE }, (_, i) => (i === 0 ? signature : `${signature}#${i + 1}`)) : [];
  return sparkTx(async (tx) => {
    await lockUser(tx, userId);
    const rows = await tx.select({ key: p0DeviceGrants.deviceKey }).from(p0DeviceGrants).where(inArray(p0DeviceGrants.deviceKey, [didKey, ...places]));
    const used = new Set(rows.map((row) => row.key));
    const free = places.filter((key) => !used.has(key));
    if (used.has(didKey) || (signature && !free.length)) return { granted: false, reason: "device_used" as const };
    try {
      await insertEntry(tx, {
        userId,
        amount: SPARK.signupGrant,
        type: "grant_signup",
        status: "committed",
        idempotencyKey: `signup:${userId}`,
      });
    } catch (error) {
      if (isDuplicateKey(error)) return { granted: false, reason: "already_granted" as const };
      throw error;
    }
    await tx.insert(p0DeviceGrants).values({ deviceKey: didKey, userId, ipPrefix: prefix });
    // Two friends signing up in the same second can want the same place: the loser takes the next one.
    for (const deviceKey of free) {
      try {
        await tx.insert(p0DeviceGrants).values({ deviceKey, userId, ipPrefix: prefix });
        break;
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }
    }
    return { granted: true };
  });
}

/** Idempotent grant (referral bonuses and similar). Returns false if the key was already used. */
export async function grantSpark(
  userId: number,
  amount: number,
  type: Extract<EntryType, "grant_referral_inviter" | "grant_referral_invitee" | "admin_adjust">,
  idempotencyKey: string,
  note?: string
): Promise<boolean> {
  if (amount === 0) return false;
  const db = requireDb();
  try {
    await insertEntry(db, { userId, amount, type, status: "committed", idempotencyKey, note });
    return true;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
}

export async function recentSparkEntries(userId: number, limit = 25): Promise<Phase0SparkLedgerEntry[]> {
  const db = requireDb();
  return db
    .select()
    .from(p0SparkLedger)
    .where(eq(p0SparkLedger.userId, userId))
    .orderBy(desc(p0SparkLedger.createdAt))
    .limit(limit);
}

export async function totalSparkStats(): Promise<{ consumed: number; remaining: number }> {
  const db = requireDb();
  const [row] = await db
    .select({
      consumed: sql<string | null>`SUM(CASE WHEN ${p0SparkLedger.amount} < 0 THEN -${p0SparkLedger.amount} ELSE 0 END)`,
      remaining: sql<string | null>`SUM(${p0SparkLedger.amount})`,
    })
    .from(p0SparkLedger)
    .where(ne(p0SparkLedger.status, "reversed"));
  return { consumed: Number(row?.consumed ?? 0), remaining: Number(row?.remaining ?? 0) };
}
