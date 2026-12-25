// Protects the shared daily forge quota, so one account cannot close the forge for everyone.
//
// A failed forge gives the Spark back, which is right for an unlucky player, but
// its provider calls are already spent. So a player whose designs keep failing
// waits a while before the next one. Provider outages are our failure and never count.
import { and, count, eq, gte, inArray, like, or, sql } from "drizzle-orm";
import { requireDb } from "./db";
import { p0GenerationRuns } from "../drizzle/schema";

export const FAILED_FORGES = { limit: 5, windowMinutes: 60 } as const;

export const FORGE_SLIPPING_MESSAGE =
  "Your last few designs would not hold their shape, so the forge needs a rest from them. Try again in an hour, with different words. No Spark was spent.";

const PLAYER_CAUSED = ["schema_invalid", "text_profanity", "text_link", "text_rejected"];

export async function failedForgesReached(userId: number): Promise<boolean> {
  const [row] = await requireDb()
    .select({ n: count() })
    .from(p0GenerationRuns)
    .where(
      and(
        eq(p0GenerationRuns.userId, userId),
        eq(p0GenerationRuns.outcome, "refunded"),
        // The database clock on both sides: created_at is stamped by the database.
        gte(p0GenerationRuns.createdAt, sql`CURRENT_TIMESTAMP(3) - INTERVAL ${sql.raw(String(FAILED_FORGES.windowMinutes))} MINUTE`),
        or(inArray(p0GenerationRuns.failureReason, PLAYER_CAUSED), like(p0GenerationRuns.failureReason, "text_2c_%"))
      )
    );
  return Number(row?.n ?? 0) >= FAILED_FORGES.limit;
}
