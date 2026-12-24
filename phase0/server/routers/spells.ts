import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, protectedProcedure } from "../_core/trpc";
import { SpellCreationInputSchema, SpellMendInputSchema } from "../../shared/validation";
import { mendSpell, type SpellMendResult } from "../spell-mend";
import { FEATURES, VALIDATION_MESSAGES } from "../../shared/constants";
import { getStoneBalance } from "../stones";
import {
  getBaseSpells,
  getFeaturedSpells,
  getMySpells,
  getSpellPublic,
  incrementShareCount,
} from "../spell-pipeline";
import { getSparkBalance, recentSparkEntries } from "../spark";
import { trackEvent } from "../analytics";
import { hitRateLimit } from "../db-rate-limit";
import { CodexError, codexStanding, listCodex, setCodexShared, voteOnSpell } from "../codex";
import { acknowledgeForged, createOrQueue, forgeQueueFor, withdrawQueued } from "../forge-queue";

const SHARE_DEDUP_WINDOW_MS = 60 * 60 * 1000;
const recentShareOpens = new Map<string, number>();

function isDuplicateShareOpen(ip: string, spellId: string): boolean {
  const now = Date.now();
  const key = `${ip}:${spellId}`;

  if (recentShareOpens.size > 10_000) {
    for (const [k, ts] of recentShareOpens) {
      if (now - ts > SHARE_DEDUP_WINDOW_MS) recentShareOpens.delete(k);
    }
  }

  const lastOpen = recentShareOpens.get(key);
  if (lastOpen !== undefined && now - lastOpen < SHARE_DEDUP_WINDOW_MS) {
    return true;
  }

  recentShareOpens.set(key, now);
  return false;
}

export const spellsRouter = router({
  create: protectedProcedure
    // requestId: a random id for one press of the button, so a request that arrives twice forges once.
    .input(SpellCreationInputSchema.extend({ requestId: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/).optional() }))
    .mutation(async ({ ctx, input: { requestId, ...input } }) => {
      await trackEvent({
        eventType: "creation_started",
        userId: ctx.user.id,
        sessionId: ctx.sessionId,
        metadata: { element: input.element, category: input.category },
      });

      // When the forge is cooling the request joins the forge queue instead of failing.
      const result = await createOrQueue(ctx.user.id, input, { sessionId: ctx.sessionId, requestId });

      // A cooling forge is logged by the breaker as creation_blocked_spend_cap, and by the queue as creation_queued.
      const outcome = result.success
        ? "creation_succeeded"
        : result.code === "generation_failed"
          ? "creation_refunded"
          : result.code === "input_rejected"
            ? "creation_rejected"
            : null;
      if (outcome) {
        await trackEvent({
          eventType: outcome,
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          metadata:
            "spell" in result && result.spell
              ? { spellId: result.spell.id, element: result.spell.element, category: result.spell.category }
              : { code: result.code },
        });
      }

      // Denominator for the fake-door metric: players who ran out (once per player per day).
      if (result.code === "no_spark" || (result.success && result.sparkBalance === 0)) {
        const first = await hitRateLimit(`sparkzero:${ctx.user.id}`, 1, 86_400);
        if (first.allowed) await trackEvent({ eventType: "spark_zero_reached", userId: ctx.user.id, sessionId: ctx.sessionId, metadata: {} });
      }

      return result;
    }),

  /** Designs waiting at the forge, and outcomes the player has not been shown yet. */
  forgeQueue: protectedProcedure.query(({ ctx }) => forgeQueueFor(ctx.user.id)),

  ackForgeQueue: protectedProcedure.input(z.object({ ids: z.array(z.string().max(36)).max(20) })).mutation(async ({ ctx, input }) => {
    await acknowledgeForged(ctx.user.id, input.ids);
    return { success: true };
  }),

  withdrawQueued: protectedProcedure.input(z.object({ id: z.string().max(36) })).mutation(async ({ ctx, input }) => {
    return { success: await withdrawQueued(ctx.user.id, input.id) };
  }),

  /** Mending (Master Doc 6.7): refine an own spell into a new linked spell for one Refinement Stone. */
  mend: protectedProcedure.input(SpellMendInputSchema).mutation(async ({ ctx, input }): Promise<SpellMendResult> => {
    // Built, but not open until the battle release (FEATURES in shared/constants.ts).
    if (!FEATURES.refinement) return { success: false, code: "not_allowed", error: VALIDATION_MESSAGES.MEND_NOT_OPEN };
    await trackEvent({ eventType: "mend_started", userId: ctx.user.id, sessionId: ctx.sessionId, metadata: { spellId: input.spellId } });
    const result = await mendSpell(ctx.user.id, input, { sessionId: ctx.sessionId });
    const outcome = result.success
      ? "mend_succeeded"
      : result.code === "generation_failed"
        ? "mend_refunded"
        : result.code === "input_rejected"
          ? "mend_rejected"
          : null;
    if (outcome) {
      await trackEvent({
        eventType: outcome,
        userId: ctx.user.id,
        sessionId: ctx.sessionId,
        metadata: result.spell ? { spellId: result.spell.id, refinedFromId: input.spellId } : { code: result.code, refinedFromId: input.spellId },
      });
    }
    return result;
  }),

  stoneBalance: protectedProcedure.query(async ({ ctx }) => {
    return { balance: await getStoneBalance(ctx.user.id) };
  }),

  mySpells: protectedProcedure.query(async ({ ctx }) => {
    return getMySpells(ctx.user.id);
  }),

  sparkBalance: protectedProcedure.query(async ({ ctx }) => {
    return getSparkBalance(ctx.user.id);
  }),

  sparkTransactions: protectedProcedure.query(async ({ ctx }) => {
    return recentSparkEntries(ctx.user.id);
  }),

  baseSpells: publicProcedure.query(() => getBaseSpells()),

  /** The Codex: player spells their owners chose to show, with votes. No sign-in needed to look. */
  codex: publicProcedure
    .input(z.object({ sort: z.enum(["new", "top"]).default("new"), limit: z.number().int().min(1).max(60).default(24) }).optional())
    .query(({ ctx, input }) => listCodex({ sort: input?.sort ?? "new", limit: input?.limit ?? 24, viewerId: ctx.user?.id ?? null })),

  /** The owner shows a spell in the Codex, or takes it out. */
  setCodexShared: protectedProcedure
    .input(z.object({ spellId: z.string().min(1).max(36), shared: z.boolean(), from: z.enum(["lab", "spellbook"]).default("spellbook") }))
    .mutation(async ({ ctx, input }) => {
      try {
        const result = await setCodexShared(ctx.user.id, input.spellId, input.shared);
        await trackEvent({ eventType: "codex_shared", userId: ctx.user.id, sessionId: ctx.sessionId, metadata: { spellId: input.spellId, shared: input.shared, from: input.from } });
        return result;
      } catch (error) {
        if (error instanceof CodexError) throw new TRPCError({ code: error.code === "not_owner" ? "FORBIDDEN" : "NOT_FOUND", message: error.message });
        throw error;
      }
    }),

  vote: protectedProcedure
    .input(z.object({ spellId: z.string().min(1).max(36), value: z.union([z.literal(1), z.literal(-1), z.literal(0)]) }))
    .mutation(async ({ ctx, input }) => {
      const limit = await hitRateLimit(`vote:${ctx.user.id}`, 120, 3600);
      if (!limit.allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Slow down a little, then vote again." });
      try {
        const result = await voteOnSpell(ctx.user.id, input.spellId, input.value);
        await trackEvent({ eventType: "codex_voted", userId: ctx.user.id, sessionId: ctx.sessionId, metadata: { spellId: input.spellId, value: input.value } });
        return result;
      } catch (error) {
        if (error instanceof CodexError) throw new TRPCError({ code: error.code === "own_spell" ? "BAD_REQUEST" : "NOT_FOUND", message: error.message });
        throw error;
      }
    }),

  /** The mage's standing for the Sanctum: spells made, shown in the Codex, votes, link opens. */
  standing: protectedProcedure.query(({ ctx }) => codexStanding(ctx.user.id)),

  featured: publicProcedure.query(async () => {
    return getFeaturedSpells(5);
  }),

  getSpellPublic: publicProcedure
    .input(z.object({ spellId: z.string().min(1) }))
    .query(async ({ input }) => {
      return getSpellPublic(input.spellId);
    }),

  recordShareOpen: publicProcedure
    .input(
      z.object({
        spellId: z.string().min(1).max(36),
        referrer: z.string().max(200).optional(),
        channel: z.string().regex(/^[a-z0-9._-]{1,32}$/).optional(),
        campaign: z.string().regex(/^[a-z0-9._-]{1,32}$/).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const ip = ctx.ip ?? "unknown";
      if (isDuplicateShareOpen(ip, input.spellId)) {
        return { success: true, deduplicated: true };
      }
      const spell = await getSpellPublic(input.spellId);
      if (!spell) return { success: false, deduplicated: false };
      // The owner opening their own link is not a share.
      if (ctx.user?.id === spell.ownerId) return { success: true, deduplicated: true };
      await incrementShareCount(input.spellId);
      await trackEvent({
        eventType: "preview_viewed",
        userId: ctx.user?.id ?? null,
        sessionId: ctx.sessionId,
        metadata: { spellId: input.spellId, ownerId: spell.ownerId, referrer: input.referrer ?? null, channel: input.channel ?? null, campaign: input.campaign ?? null },
      });
      return { success: true, deduplicated: false };
    }),
});