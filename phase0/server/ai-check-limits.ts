// Per-player limits on writes that run a provider check but cost no Spark
// (reviews and mage names: Layer 2b moderation, and Layer 2c on a borderline
// verdict). Spark bounds creation; nothing bounded these, so one account in a
// loop could use up the shared free-tier moderation and text quota and pause
// forging for every player. Counted before the check runs, in MySQL, so a
// restart does not reset them and parallel calls cannot slip past.
import { TRPCError } from "@trpc/server";
import { hitRateLimit } from "./db-rate-limit";

export type AiCheckKind = "review" | "name";

export const AI_CHECK_LIMITS: Record<AiCheckKind, ReadonlyArray<{ limit: number; windowSeconds: number }>> = {
  // A player rarely reviews more than a handful of spells in a sitting.
  review: [
    { limit: 10, windowSeconds: 3_600 },
    { limit: 30, windowSeconds: 86_400 },
  ],
  // Names are chosen once and changed rarely; a taken name is refused before this counts.
  name: [{ limit: 10, windowSeconds: 86_400 }],
};

export const AI_CHECK_LIMIT_MESSAGES: Record<AiCheckKind, string> = {
  review: "You have written a lot of reviews for now. Try again in a little while.",
  name: "That is a lot of names for one day. Try again tomorrow.",
};

/** Counts one check for this player; throws TOO_MANY_REQUESTS once a window is full. */
export async function limitAiCheck(kind: AiCheckKind, userId: number, now = Date.now()): Promise<void> {
  for (const { limit, windowSeconds } of AI_CHECK_LIMITS[kind]) {
    const result = await hitRateLimit(`aicheck:${kind}:${userId}:${windowSeconds}`, limit, windowSeconds, now);
    if (!result.allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: AI_CHECK_LIMIT_MESSAGES[kind] });
  }
}
