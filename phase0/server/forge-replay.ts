// One press of "Spend 1 Spark" makes one spell, however many times the request arrives.
//
// A phone that loses signal while the forge works never sees the answer, and
// browsers may send a POST again by themselves when a connection drops. Each
// arrival used to be a new creation: a second spell and a second Spark for one
// press. The Lab now sends a random id with each press; the run's id is made
// from it, so the table's primary key lets only the first arrival forge. Later
// ones wait for that run and get its answer.
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { requireDb } from "./db";
import { p0GenerationRuns, p0Spells } from "../drizzle/schema";
import { getSparkBalance } from "./spark";
import { toPublicSpell } from "../shared/spell-view";
import { VALIDATION_MESSAGES } from "../shared/constants";
import type { SpellCreationResult } from "./spell-pipeline";

export const STILL_FORGING_MESSAGE = "The forge is still at work on that spell. It will be in your Spellbook when it is done.";

/** Under the 120 seconds the proxy in front of the API allows. */
const WAIT_MS = 90_000;
const POLL_MS = 1_000;
/** A run open longer than this was cut off by a restart: its Spark comes back by itself (server/spark.ts). */
const ABANDONED_MS = 10 * 60_000;

/** The same player and press always give the same id. Another player's request id can never reach this one. */
export function idForRequest(userId: number, requestId: string, use: "run" | "queue" = "run"): string {
  return createHash("sha256").update(`${use}:${userId}:${requestId}`).digest("base64url").slice(0, 36);
}

export function isDuplicateKey(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

/** The answer an earlier arrival of this request got, waiting for it if it is still being forged. Null when there was none. */
export async function earlierAnswer(
  userId: number,
  runId: string,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
): Promise<SpellCreationResult | null> {
  const db = requireDb();
  for (let waited = 0; ; waited += POLL_MS) {
    const [run] = await db
      .select({ outcome: p0GenerationRuns.outcome, createdAt: p0GenerationRuns.createdAt })
      .from(p0GenerationRuns)
      .where(and(eq(p0GenerationRuns.id, runId), eq(p0GenerationRuns.userId, userId)))
      .limit(1);
    if (!run) return null;
    // The spell row is what counts: closing the run is bookkeeping that may fail on its own.
    const [spell] = await db.select().from(p0Spells).where(and(eq(p0Spells.id, runId), eq(p0Spells.ownerId, userId))).limit(1);
    const { balance } = await getSparkBalance(userId);
    if (spell) return { success: true, spell: toPublicSpell(spell), sparkBalance: balance };
    if (run.outcome === "user_rejected") return { success: false, code: "input_rejected", error: VALIDATION_MESSAGES.INPUT_REJECTED, sparkBalance: balance };
    if (run.outcome !== "running" || Date.now() - run.createdAt.getTime() > ABANDONED_MS) {
      return { success: false, code: "generation_failed", error: VALIDATION_MESSAGES.GENERATION_FAILED, sparkBalance: balance };
    }
    if (waited >= WAIT_MS) return { success: false, code: "still_forging", error: STILL_FORGING_MESSAGE, sparkBalance: balance };
    await sleep(POLL_MS);
  }
}
