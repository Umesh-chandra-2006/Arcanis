import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure as signedIn } from "../_core/trpc";
import { FEATURES } from "../../shared/constants";
import { AVATAR_CHOICE_KEYS, BATTLE, BATTLE_MESSAGES } from "../../shared/battle";
import { BattleError } from "../battle/engine";
import { MinigameEventsSchema } from "../battle/minigames";
import {
  BattleRulesError,
  beginCast,
  currentBattle,
  forfeitBattle,
  getBattle,
  getDeck,
  listNotifications,
  markNotificationsRead,
  passTurn,
  recentBattles,
  saveDeck,
  startBattle,
  startGuidedBattle,
  submitCast,
} from "../battle/service";

const BattleId = z.string().min(1).max(36);
const SpellId = z.string().min(1).max(36);

/** Turns a rule refusal into a message the player can read; anything else stays a server error. */
async function rules<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof BattleRulesError) {
      throw new TRPCError({ code: error.code === "NOT_FOUND" ? "NOT_FOUND" : error.code === "CONFLICT" ? "CONFLICT" : "BAD_REQUEST", message: error.message });
    }
    if (error instanceof BattleError) throw new TRPCError({ code: "BAD_REQUEST", message: BATTLE_MESSAGES.CANNOT_CAST });
    throw error;
  }
}

// Battles call no provider and spend nothing, but every route still needs a session.
const protectedProcedure = signedIn.use(({ next }) => {
  if (!FEATURES.battles) throw new TRPCError({ code: "FORBIDDEN", message: "Battles are not open yet." });
  return next();
});

export const battlesRouter = router({
  deck: protectedProcedure.query(({ ctx }) => getDeck(ctx.user.id)),

  saveDeck: protectedProcedure
    .input(z.object({ spellIds: z.array(SpellId).min(BATTLE.deckMin).max(BATTLE.deckMax), avatar: z.enum(AVATAR_CHOICE_KEYS) }))
    .mutation(({ ctx, input }) => rules(() => saveDeck(ctx.user.id, input))),

  current: protectedProcedure.query(({ ctx }) => rules(() => currentBattle(ctx.user.id))),

  get: protectedProcedure.input(z.object({ battleId: BattleId })).query(({ ctx, input }) => rules(() => getBattle(ctx.user.id, input.battleId))),

  recent: protectedProcedure.query(({ ctx }) => recentBattles(ctx.user.id)),

  start: protectedProcedure
    .input(z.object({ mode: z.enum(["brawl", "training"]), rematchUserId: z.number().int().positive().optional() }))
    .mutation(({ ctx, input }) => rules(() => startBattle(ctx.user.id, input))),

  /** The first battle: builds a starter deck when the player has none. */
  startGuided: protectedProcedure.input(z.object({ avatar: z.enum(AVATAR_CHOICE_KEYS) })).mutation(({ ctx, input }) => rules(() => startGuidedBattle(ctx.user.id, input.avatar))),

  beginCast: protectedProcedure
    .input(
      z.object({
        battleId: BattleId,
        spellId: SpellId,
        target: z.enum(["mage", "summon"]).optional(),
        directive: z.enum(["attack", "defend", "support"]).optional(),
        summonSkill: z.string().max(32).optional(),
        release: z.boolean().optional(),
      })
    )
    .mutation(({ ctx, input: { battleId, ...choice } }) => rules(() => beginCast(ctx.user.id, battleId, choice))),

  // Raw input events only: there is no field through which a client could send a score.
  submitCast: protectedProcedure
    .input(z.object({ battleId: BattleId, events: MinigameEventsSchema }))
    .mutation(({ ctx, input }) => rules(() => submitCast(ctx.user.id, input.battleId, input.events))),

  pass: protectedProcedure
    .input(z.object({ battleId: BattleId, summonSkill: z.string().max(32).optional(), release: z.boolean().optional() }))
    .mutation(({ ctx, input: { battleId, ...options } }) => rules(() => passTurn(ctx.user.id, battleId, options))),

  forfeit: protectedProcedure.input(z.object({ battleId: BattleId })).mutation(({ ctx, input }) => rules(() => forfeitBattle(ctx.user.id, input.battleId))),

  inbox: protectedProcedure.query(({ ctx }) => listNotifications(ctx.user.id)),

  markInboxRead: protectedProcedure.mutation(({ ctx }) => markNotificationsRead(ctx.user.id)),
});
