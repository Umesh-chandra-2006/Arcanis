// Battle sessions (Build Plan 8.5, 8.6; tasks B5, B7). The opponent is a stored
// profile snapshot, or the training construct, piloted by pilot.ts: no LLM and
// no other provider is ever called from here. The human is always side "a".
//
// The live state sits in the battle row (`session`) and holds Will numbers; it
// is only ever turned into a `BattleScreen`, built from `toBattleView`.
import crypto from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { nanoid } from "nanoid";
import { requireDb } from "../db";
import { trackEvent } from "../analytics";
import {
  p0Battles,
  p0Decks,
  p0MinigameResults,
  p0Notifications,
  p0ProfileSnapshots,
  p0Spells,
  p0Users,
  type Phase0Battle,
  type Phase0Spell,
} from "../../drizzle/schema";
import { AVATAR_CHOICE_KEYS, BATTLE, BATTLE_MESSAGES, type AvatarChoice } from "../../shared/battle";
import { strainOf, type Strain } from "../../shared/taxonomy";
import { AVATARS, type AvatarKey, type TerrainKey } from "./config";
import { castableSpells, createBattle, forfeit, nextRandom, resolveTurn, summonProfile } from "./engine";
import {
  DEFAULT_POPULATION_MEDIAN,
  MINIGAME_CONFIG,
  MINIGAME_GROUPS,
  median,
  minigameGroupFor,
  minigameLayout,
  pilotedAccuracy,
  scoreMinigame,
  type MinigameGroup,
  type MinigameLayout,
} from "./minigames";
import { NEUTRAL_PLAYSTYLE, chooseAction, playstyleFromHistory, strengthBand, type CastRecord, type Playstyle } from "./pilot";
import { toBattleView, type BattleView } from "./view";
import type { BattleAction, BattleSpell, BattleState, SummonDirective, SummonSkill } from "./types";

export class BattleRulesError extends Error {
  constructor(public code: keyof typeof BATTLE_MESSAGES) {
    super(BATTLE_MESSAGES[code]);
  }
}

const SAMPLES_PER_GROUP = 50;
const MEDIAN_WINDOW = 500;
const MEDIAN_TTL_MS = 24 * 60 * 60 * 1000;
const HISTORY_BATTLES = 20;
/** A player with fewer finished battles than this only meets profiles as fresh as they are. */
const FRESH_BATTLES = 3;
const FRESH_OPPONENT_SAMPLE = 10;
export const TRAINING_OPPONENT = "Training Construct";
/** Stands in for the name of an opponent whose account has been deleted. */
export const DEPARTED_OPPONENT = "A departed mage";
/** An account that has not chosen a name still carries one made from its email address: no other player may see it. */
const publicName = (user: { username: string; nameChosen: boolean } | undefined) => (user?.nameChosen ? user.username : "A nameless mage");

interface CastChoice {
  spellId: string;
  target?: "mage" | "summon";
  directive?: SummonDirective;
  summonSkill?: string;
  release?: boolean;
}

interface PendingCast extends CastChoice {
  group: MinigameGroup;
  seed: number;
  deadline: number;
}

export interface BattleSession {
  state: BattleState;
  pilot: {
    rng: number;
    style: Playstyle;
    samples: Partial<Record<MinigameGroup, number[]>>;
    medians: Record<MinigameGroup, number>;
  };
  pending: PendingCast | null;
  turnDeadline: number;
  casts: CastRecord[];
  opponentName: string;
  /** The first battle, with tips on the page. */
  guided?: boolean;
}

export interface BattleScreen {
  id: string;
  mode: "brawl" | "training";
  /** A training opponent is always labelled as one (Build Plan 8.5). */
  opponent: { type: "profile" | "system_bot"; name: string };
  view: BattleView;
  deck: Array<{
    id: string;
    name: string;
    element: BattleSpell["element"];
    category: BattleSpell["category"];
    castType: BattleSpell["castType"];
    tier: BattleSpell["tier"];
    strain: Strain;
    summon: { mode: "autonomous" | "controlled"; skills: SummonSkill[] } | null;
  }>;
  minigame: { layout: MinigameLayout; deadline: number } | null;
  turnDeadline: number | null;
  serverNow: number;
  result: "won" | "lost" | "draw" | null;
  /** How it ended, when it was not a mage falling. */
  ending: "turn_limit" | "exhausted" | "forfeit" | null;
  guided: boolean;
}

const randomSeed = () => crypto.randomInt(1, 2 ** 31 - 1);

export function toBattleSpell(row: Phase0Spell): BattleSpell {
  return {
    id: row.id,
    name: row.name,
    element: row.element,
    category: row.category,
    secondaryCategory: row.secondaryCategory,
    castType: row.castType,
    tier: row.tier,
    damageMin: row.damageMin,
    damageMax: row.damageMax,
    mpCost: row.mpCost,
    willCostMin: row.willCostMin,
    willCostMax: row.willCostMax,
    castTimeMs: row.castTimeMs,
    scalingFactor: row.scalingFactor,
    mpModifier: row.mpModifier,
    interruptionThreshold: row.interruptionThreshold,
    maintenanceCostPerTurn: row.maintenanceCostPerTurn,
    drainRatio: row.drainRatio,
  };
}

// ---- decks and snapshots ----

export interface DeckView {
  spellIds: string[];
  avatar: AvatarChoice;
}

export async function getDeck(userId: number): Promise<DeckView | null> {
  const [row] = await requireDb().select().from(p0Decks).where(eq(p0Decks.userId, userId)).limit(1);
  return row ? { spellIds: row.spellIds, avatar: row.avatar as AvatarChoice } : null;
}

/** Own spells and platform spells of an open tier, granted (research done) and not taken down. */
async function loadDeckSpells(userId: number, spellIds: string[]): Promise<BattleSpell[]> {
  const rows = await requireDb().select().from(p0Spells).where(inArray(p0Spells.id, spellIds));
  const now = Date.now();
  const usable = rows.filter(
    (r) => BATTLE.deckTiers.includes(r.tier) && (r.ownerId === userId || r.isPlatformSpell) && r.removedAt === null && r.researchReadyAt.getTime() <= now && (r.isPublic || r.ownerId === userId)
  );
  const byId = new Map(usable.map((r) => [r.id, r]));
  return spellIds.flatMap((id) => (byId.has(id) ? [toBattleSpell(byId.get(id)!)] : []));
}

async function finishedCasts(userId: number): Promise<{ casts: CastRecord[]; battles: number }> {
  const rows = await requireDb()
    .select({ casts: p0Battles.humanCasts })
    .from(p0Battles)
    .where(and(eq(p0Battles.humanId, userId), eq(p0Battles.status, "finished")))
    .orderBy(desc(p0Battles.createdAt))
    .limit(HISTORY_BATTLES);
  return { casts: rows.flatMap((r) => (r.casts as CastRecord[] | null) ?? []), battles: rows.length };
}

/** Saves the deck and cuts a fresh profile snapshot from it (Build Plan 8.5). */
export async function saveDeck(userId: number, input: { spellIds: string[]; avatar: AvatarChoice }): Promise<DeckView> {
  const ids = [...new Set(input.spellIds)];
  if (ids.length < BATTLE.deckMin || ids.length > BATTLE.deckMax) throw new BattleRulesError("DECK_SIZE");
  if (!AVATAR_CHOICE_KEYS.includes(input.avatar)) throw new BattleRulesError("DECK_SPELL");
  const deck = await loadDeckSpells(userId, ids);
  if (deck.length !== ids.length) throw new BattleRulesError("DECK_SPELL");

  const db = requireDb();
  const { casts, battles } = await finishedCasts(userId);
  const style = playstyleFromHistory(casts);
  await db
    .insert(p0Decks)
    .values({ userId, spellIds: ids, avatar: input.avatar })
    .onDuplicateKeyUpdate({ set: { spellIds: ids, avatar: input.avatar, updatedAt: new Date() } });
  await db.update(p0ProfileSnapshots).set({ isActive: false }).where(and(eq(p0ProfileSnapshots.userId, userId), eq(p0ProfileSnapshots.isActive, true)));
  await db.insert(p0ProfileSnapshots).values({
    id: nanoid(36),
    userId,
    deck,
    avatar: input.avatar,
    strengthBand: strengthBand(deck),
    aggression: style.aggression,
    riskTolerance: style.risk,
    resourceDiscipline: style.discipline,
    sampleSize: battles,
  });
  return { spellIds: ids, avatar: input.avatar };
}

// ---- piloted accuracy inputs ----

let medianCache: { at: number; value: Record<MinigameGroup, number> } | null = null;

/** Recomputed at most daily; harness defaults until a group has results (Build Plan 8.5). */
export async function populationMedians(now = Date.now(), force = false): Promise<Record<MinigameGroup, number>> {
  if (!force && medianCache && now - medianCache.at < MEDIAN_TTL_MS) return medianCache.value;
  const value = { ...DEFAULT_POPULATION_MEDIAN };
  for (const group of MINIGAME_GROUPS) {
    const rows = await requireDb()
      .select({ accuracy: p0MinigameResults.accuracy })
      .from(p0MinigameResults)
      .where(eq(p0MinigameResults.elementGroup, group))
      .orderBy(desc(p0MinigameResults.createdAt))
      .limit(MEDIAN_WINDOW);
    value[group] = median(rows.map((r) => r.accuracy)) ?? DEFAULT_POPULATION_MEDIAN[group];
  }
  medianCache = { at: now, value };
  return value;
}

async function ownerSamples(userId: number): Promise<Partial<Record<MinigameGroup, number[]>>> {
  const rows = await requireDb()
    .select({ group: p0MinigameResults.elementGroup, accuracy: p0MinigameResults.accuracy })
    .from(p0MinigameResults)
    .where(eq(p0MinigameResults.userId, userId))
    .orderBy(desc(p0MinigameResults.createdAt))
    .limit(SAMPLES_PER_GROUP * MINIGAME_GROUPS.length);
  const out: Partial<Record<MinigameGroup, number[]>> = {};
  for (const r of rows) {
    const list = (out[r.group as MinigameGroup] ??= []);
    if (list.length < SAMPLES_PER_GROUP) list.push(r.accuracy);
  }
  return out;
}

// ---- matchmaking ----

interface Opponent {
  type: "profile" | "system_bot";
  name: string;
  userId: number | null;
  snapshotId: string | null;
  deck: BattleSpell[];
  avatar: AvatarKey;
  style: Playstyle;
  samples: Partial<Record<MinigameGroup, number[]>>;
}

async function trainingOpponent(seed: number): Promise<Opponent> {
  const rows = await requireDb()
    .select()
    .from(p0Spells)
    .where(and(eq(p0Spells.isPlatformSpell, true), eq(p0Spells.isPublic, true), eq(p0Spells.tier, "Basic")));
  const pool = rows.filter((r) => r.removedAt === null).sort((x, y) => x.name.localeCompare(y.name));
  const r = { rng: seed };
  const deck: BattleSpell[] = [];
  while (deck.length < BATTLE.deckMax && pool.length) deck.push(toBattleSpell(pool.splice(Math.floor(nextRandom(r) * pool.length), 1)[0]));
  return { type: "system_bot", name: TRAINING_OPPONENT, userId: null, snapshotId: null, deck, avatar: "ashen", style: NEUTRAL_PLAYSTYLE, samples: {} };
}

/** Null when the stored profile may no longer be fought: its owner is banned or gone, or too few of its spells are left. */
async function profileOpponent(snapshot: typeof p0ProfileSnapshots.$inferSelect): Promise<Opponent | null> {
  const [owner] = await requireDb().select({ username: p0Users.username, nameChosen: p0Users.nameChosen, bannedAt: p0Users.bannedAt }).from(p0Users).where(eq(p0Users.id, snapshot.userId)).limit(1);
  if (!owner || owner.bannedAt) return null;
  // The snapshot keeps its own copy of each spell, so one taken down by moderation since then has to be dropped here.
  const stored = snapshot.deck as BattleSpell[];
  const live = await requireDb()
    .select({ id: p0Spells.id })
    .from(p0Spells)
    .where(and(inArray(p0Spells.id, stored.map((s) => s.id)), isNull(p0Spells.removedAt)));
  const liveIds = new Set(live.map((s) => s.id));
  const deck = stored.filter((s) => liveIds.has(s.id));
  if (deck.length < BATTLE.deckMin) return null;
  return {
    type: "profile",
    name: publicName(owner),
    userId: snapshot.userId,
    snapshotId: snapshot.id,
    deck,
    avatar: snapshot.avatar as AvatarKey,
    style: { aggression: snapshot.aggression, risk: snapshot.riskTolerance, discipline: snapshot.resourceDiscipline },
    samples: await ownerSamples(snapshot.userId),
  };
}

/**
 * A stored profile within one strength band, never the player's own and never
 * the one just fought. Fresh players only meet fresh profiles. Null means the
 * pool has nobody, and the caller falls back to the training construct.
 */
async function findProfile(userId: number, band: number, seed: number): Promise<Opponent | null> {
  const db = requireDb();
  const [last] = await db
    .select({ opponentUserId: p0Battles.opponentUserId })
    .from(p0Battles)
    .where(eq(p0Battles.humanId, userId))
    .orderBy(desc(p0Battles.createdAt))
    .limit(1);
  const { battles } = await finishedCasts(userId);
  const conditions = [
    eq(p0ProfileSnapshots.isActive, true),
    ne(p0ProfileSnapshots.userId, userId),
    gte(p0ProfileSnapshots.strengthBand, band - 1),
    lte(p0ProfileSnapshots.strengthBand, band + 1),
  ];
  if (battles < FRESH_BATTLES) conditions.push(lte(p0ProfileSnapshots.sampleSize, FRESH_OPPONENT_SAMPLE));
  const pool = (await db.select().from(p0ProfileSnapshots).where(and(...conditions)).orderBy(desc(p0ProfileSnapshots.createdAt)).limit(40)).filter(
    (s) => s.userId !== last?.opponentUserId
  );
  const pick = { rng: seed ^ 0x51ed27 };
  while (pool.length) {
    const [snapshot] = pool.splice(Math.floor(nextRandom(pick) * pool.length), 1);
    const opponent = await profileOpponent(snapshot);
    if (opponent) return opponent;
  }
  return null;
}

// ---- session mechanics ----

function runPilot(session: BattleSession) {
  const rand = () => nextRandom(session.pilot);
  while (session.state.status === "active" && session.state.active === "b") {
    const action = chooseAction(
      session.state,
      session.pilot.style,
      (spell) => {
        const group = minigameGroupFor(spell);
        return pilotedAccuracy(session.pilot.samples[group] ?? [], session.pilot.medians[group], rand);
      },
      rand
    );
    session.state = resolveTurn(session.state, action);
  }
}

function humanTurn(session: BattleSession, action: BattleAction, now: number) {
  session.pending = null;
  session.state = resolveTurn(session.state, action);
  runPilot(session);
  session.turnDeadline = now + BATTLE.turnMs;
}

/** The turn timer and the forfeit window, applied when the battle is next touched (Master Doc 11.8). */
function settleTimers(session: BattleSession, now: number): boolean {
  if (session.state.status !== "active" || session.state.active !== "a") return false;
  const deadline = Math.max(session.turnDeadline, session.pending?.deadline ?? 0);
  if (now <= deadline) return false;
  if (now > deadline + BATTLE.forfeitMs) {
    session.pending = null;
    session.state = forfeit(session.state, "a");
  } else humanTurn(session, { type: "timeout" }, now);
  return true;
}

function screenOf(row: Phase0Battle, session: BattleSession, now: number): BattleScreen {
  const s = session.state;
  const active = s.status === "active";
  return {
    id: row.id,
    mode: row.mode,
    opponent: { type: row.opponentType, name: session.opponentName },
    view: toBattleView(s, "a"),
    deck: s.a.deck.map((spell) => {
      const profile = spell.category === "Summon" ? summonProfile(spell) : null;
      return {
        id: spell.id,
        name: spell.name,
        element: spell.element,
        category: spell.category,
        castType: spell.castType,
        tier: spell.tier,
        strain: strainOf(spell.tier, (spell.willCostMin + spell.willCostMax) / 2),
        summon: profile ? { mode: profile.mode, skills: profile.skills } : null,
      };
    }),
    minigame: active && session.pending ? { layout: minigameLayout(session.pending.group, session.pending.seed), deadline: session.pending.deadline } : null,
    turnDeadline: active && s.active === "a" ? session.turnDeadline : null,
    serverNow: now,
    result: s.winner === null ? null : s.winner === "a" ? "won" : s.winner === "b" ? "lost" : "draw",
    ending: (["turn_limit", "exhausted", "forfeit"] as const).find((r) => !active && s.log.at(-1)?.reason === r) ?? null,
    guided: !!session.guided,
  };
}

async function loadBattle(userId: number, battleId: string): Promise<{ row: Phase0Battle; session: BattleSession }> {
  const [row] = await requireDb().select().from(p0Battles).where(and(eq(p0Battles.id, battleId), eq(p0Battles.humanId, userId))).limit(1);
  if (!row) throw new BattleRulesError("NOT_FOUND");
  return { row, session: structuredClone(row.session) as BattleSession };
}

async function afterFinish(row: Phase0Battle, session: BattleSession) {
  const db = requireDb();
  const humanWon = session.state.winner === "a";
  const [human] = await db.select({ username: p0Users.username, nameChosen: p0Users.nameChosen }).from(p0Users).where(eq(p0Users.id, row.humanId)).limit(1);
  // Re-engagement (Master Doc 11.3): the owner of a defeated profile hears about it.
  if (humanWon && row.opponentType === "profile" && row.opponentUserId !== null) {
    await db.insert(p0Notifications).values({
      id: nanoid(36),
      userId: row.opponentUserId,
      kind: "profile_defeated",
      payload: { battleId: row.id, byUserId: row.humanId, byName: publicName(human) },
    });
  }
  // The player's own stored profile learns from the battle just played.
  const { casts, battles } = await finishedCasts(row.humanId);
  const style = playstyleFromHistory(casts);
  await db
    .update(p0ProfileSnapshots)
    .set({ aggression: style.aggression, riskTolerance: style.risk, resourceDiscipline: style.discipline, sampleSize: battles })
    .where(and(eq(p0ProfileSnapshots.userId, row.humanId), eq(p0ProfileSnapshots.isActive, true)));
  await trackEvent({
    eventType: "battle_finished",
    userId: row.humanId,
    metadata: { battle_id: row.id, mode: row.mode, opponent_type: row.opponentType, terrain: row.terrain, turns: session.state.turn, outcome: humanWon ? "won" : session.state.winner === "b" ? "lost" : "draw" },
  });
}

/** Writes the session back. The version check makes a turn played twice fail instead of forking the battle. */
async function save(row: Phase0Battle, session: BattleSession): Promise<void> {
  const finished = session.state.status === "finished";
  const [result] = await requireDb()
    .update(p0Battles)
    .set({
      session,
      version: row.version + 1,
      turnsPlayed: session.state.turn,
      ...(finished
        ? {
            status: "finished" as const,
            winner: session.state.winner === "a" ? ("human" as const) : session.state.winner === "b" ? ("opponent" as const) : ("draw" as const),
            turnLog: session.state.log,
            willBandEvents: session.state.log.filter((e) => e.type === "feedback"),
            humanCasts: session.casts,
            endedAt: new Date(),
          }
        : {}),
    })
    .where(and(eq(p0Battles.id, row.id), eq(p0Battles.version, row.version)));
  if (!(result as { affectedRows?: number }).affectedRows) throw new BattleRulesError("CONFLICT");
  if (finished && row.status !== "finished") await afterFinish(row, session);
}

/** Loads, applies any expired timer, runs `step`, saves when something changed. */
async function withBattle(
  userId: number,
  battleId: string,
  now: number,
  step: (session: BattleSession, row: Phase0Battle) => Promise<boolean> | boolean
): Promise<BattleScreen> {
  const { row, session } = await loadBattle(userId, battleId);
  let changed = settleTimers(session, now);
  if (await step(session, row)) changed = true;
  if (changed) await save(row, session);
  return screenOf(row, session, now);
}

function requireHumanTurn(session: BattleSession) {
  if (session.state.status !== "active") throw new BattleRulesError("FINISHED");
  if (session.state.active !== "a") throw new BattleRulesError("NOT_YOUR_TURN");
}

function recordCast(session: BattleSession, spellId: string) {
  const me = session.state.a;
  const spell = me.deck.find((x) => x.id === spellId)!;
  session.casts.push({ category: spell.category, castType: spell.castType, mpShare: Math.round((spell.mpCost / Math.max(1, me.mp)) * 100) / 100 });
}

// ---- public operations ----

export async function currentBattle(userId: number, now = Date.now()): Promise<BattleScreen | null> {
  const [row] = await requireDb()
    .select({ id: p0Battles.id })
    .from(p0Battles)
    .where(and(eq(p0Battles.humanId, userId), eq(p0Battles.status, "active")))
    .orderBy(desc(p0Battles.createdAt))
    .limit(1);
  if (!row) return null;
  const screen = await getBattle(userId, row.id, now);
  return screen.result === null ? screen : null;
}

/** A read may have to settle an expired timer. If a turn or another read saved first, that result is the one to show. */
export async function getBattle(userId: number, battleId: string, now = Date.now()): Promise<BattleScreen> {
  const read = () => withBattle(userId, battleId, now, () => false);
  return read().catch((error) => {
    if (error instanceof BattleRulesError && error.code === "CONFLICT") return read();
    throw error;
  });
}

export async function startBattle(
  userId: number,
  input: { mode: "brawl" | "training"; rematchUserId?: number; terrain?: TerrainKey; seed?: number; guided?: boolean },
  now = Date.now()
): Promise<BattleScreen> {
  const running = await currentBattle(userId, now);
  if (running) return running;

  const db = requireDb();
  const deckRow = await getDeck(userId);
  if (!deckRow) throw new BattleRulesError("NO_DECK");
  const deck = await loadDeckSpells(userId, deckRow.spellIds);
  if (deck.length < BATTLE.deckMin) throw new BattleRulesError("NO_DECK");
  const [me] = await db.select({ username: p0Users.username }).from(p0Users).where(eq(p0Users.id, userId)).limit(1);
  const [mySnapshot] = await db
    .select({ id: p0ProfileSnapshots.id })
    .from(p0ProfileSnapshots)
    .where(and(eq(p0ProfileSnapshots.userId, userId), eq(p0ProfileSnapshots.isActive, true)))
    .limit(1);

  const seed = input.seed ?? randomSeed();
  let opponent: Opponent | null = null;
  if (input.rematchUserId !== undefined) {
    // An explicit rematch is the one way to meet the same profile twice in a row.
    const [snapshot] = await db
      .select()
      .from(p0ProfileSnapshots)
      .where(and(eq(p0ProfileSnapshots.userId, input.rematchUserId), eq(p0ProfileSnapshots.isActive, true)))
      .limit(1);
    if (!snapshot || snapshot.userId === userId) throw new BattleRulesError("NO_OPPONENT");
    opponent = await profileOpponent(snapshot);
    if (!opponent) throw new BattleRulesError("NO_OPPONENT");
  } else if (input.mode === "brawl") {
    opponent = await findProfile(userId, strengthBand(deck), seed);
  }
  opponent ??= await trainingOpponent(seed);
  const foeHealth = input.guided ? GUIDED_FOE_HEALTH : 1;

  const mine = AVATARS[deckRow.avatar];
  const theirs = AVATARS[opponent.avatar] ?? AVATARS.ashen;
  const session: BattleSession = {
    state: createBattle({
      seed,
      terrain: input.terrain,
      first: input.guided ? "a" : undefined,
      a: { name: me?.username ?? "You", hp: mine.hp, mp: mine.mp, willCapacity: mine.will, deck },
      b: { name: opponent.name, hp: Math.round(theirs.hp * foeHealth), mp: theirs.mp, willCapacity: theirs.will, deck: opponent.deck },
    }),
    pilot: { rng: (seed ^ 0x9e3779b9) >>> 0, style: opponent.style, samples: opponent.samples, medians: await populationMedians(now) },
    pending: null,
    turnDeadline: now + BATTLE.turnMs,
    casts: [],
    opponentName: opponent.name,
    guided: input.guided,
  };
  runPilot(session);

  const id = nanoid(36);
  const mode = opponent.type === "system_bot" && input.mode === "brawl" ? "brawl" : input.mode;
  const battle: typeof p0Battles.$inferInsert = {
    id,
    humanId: userId,
    humanSnapshotId: mySnapshot?.id ?? null,
    opponentSnapshotId: opponent.snapshotId,
    opponentUserId: opponent.userId,
    opponentType: opponent.type,
    mode,
    terrain: session.state.terrain.key,
    seed,
    session,
    turnsPlayed: session.state.turn,
  };
  // Two taps, or two tabs, must not open two battles: the player's row is locked while we look and insert.
  const alreadyOpen = await db.transaction(
    async (tx) => {
      await tx.select({ id: p0Users.id }).from(p0Users).where(eq(p0Users.id, userId)).for("update");
      const [open] = await tx
        .select({ id: p0Battles.id })
        .from(p0Battles)
        .where(and(eq(p0Battles.humanId, userId), eq(p0Battles.status, "active")))
        .limit(1);
      if (open) return open.id;
      await tx.insert(p0Battles).values(battle);
      return null;
    },
    { isolationLevel: "read committed" }
  );
  if (alreadyOpen) return getBattle(userId, alreadyOpen, now);
  await trackEvent({ eventType: "battle_started", userId, metadata: { battle_id: id, mode, opponent_type: opponent.type, terrain: session.state.terrain.key, rematch: input.rematchUserId !== undefined } });
  const [row] = await db.select().from(p0Battles).where(eq(p0Battles.id, id)).limit(1);
  return screenOf(row, session, now);
}

/** In the first battle the player moves first and the construct starts a little below full health, in plain sight, so most new players win it. */
const GUIDED_FOE_HEALTH = 0.85;
/** Five elements, five different minigames, for a player with few or no spells yet. */
const STARTER_SPELLS = ["Ember Lance", "Ice Shard", "Gale Slash", "Stone Fist", "Radiant Strike"];

/**
 * The first battle (Master Doc 18.2, step 6): the Neutral Grounds against the
 * training construct, with a starter deck of the player's newest spells filled
 * up with base spells. The deck is saved, so it is theirs to change afterwards.
 */
export async function startGuidedBattle(userId: number, avatar: AvatarChoice, now = Date.now()): Promise<BattleScreen> {
  if (!(await getDeck(userId))) {
    const db = requireDb();
    const own = await db.select({ id: p0Spells.id }).from(p0Spells).where(eq(p0Spells.ownerId, userId)).orderBy(desc(p0Spells.createdAt)).limit(20);
    const base = await db.select({ id: p0Spells.id, name: p0Spells.name }).from(p0Spells).where(and(eq(p0Spells.isPlatformSpell, true), inArray(p0Spells.name, STARTER_SPELLS)));
    base.sort((x, y) => STARTER_SPELLS.indexOf(x.name) - STARTER_SPELLS.indexOf(y.name));
    const usable = async (ids: string[]) => (ids.length ? (await loadDeckSpells(userId, ids)).map((s) => s.id) : []);
    // Two starters always come along: a deck of only, say, wards could not win.
    const mine = (await usable(own.map((s) => s.id))).slice(0, STARTER_SPELLS.length - 2);
    const starters = (await usable(base.map((s) => s.id))).slice(0, STARTER_SPELLS.length - mine.length);
    await saveDeck(userId, { spellIds: [...mine, ...starters], avatar });
  }
  return startBattle(userId, { mode: "training", terrain: "neutral_grounds", guided: true }, now);
}

/**
 * Step one of a cast: the server picks the minigame seed and deadline. With
 * under 5 seconds left on the turn the cast resolves at mid-range instead,
 * and that result is not stored as a sample (Build Plan 8.4).
 */
export async function beginCast(userId: number, battleId: string, choice: CastChoice, now = Date.now()): Promise<BattleScreen> {
  return withBattle(userId, battleId, now, (session) => {
    requireHumanTurn(session);
    if (session.pending) return false; // already issued: show the same minigame again
    const spell = session.state.a.deck.find((x) => x.id === choice.spellId);
    if (!spell || !castableSpells(session.state).some((x) => x.spellId === choice.spellId)) throw new BattleRulesError("CANNOT_CAST");
    if (session.turnDeadline - now < BATTLE.autoResolveMs) {
      recordCast(session, spell.id);
      humanTurn(session, { type: "cast", ...choice, accuracy: MINIGAME_CONFIG.autoResolveAccuracy }, now);
      return true;
    }
    const group = minigameGroupFor(spell);
    const seed = randomSeed();
    session.pending = { ...choice, group, seed, deadline: now + minigameLayout(group, seed).durationMs + MINIGAME_CONFIG.graceMs };
    return true;
  });
}

/** Step two: raw input events in, the server scores them. No accuracy number is accepted from the client. */
export async function submitCast(userId: number, battleId: string, events: unknown, now = Date.now()): Promise<BattleScreen> {
  let sample: { group: MinigameGroup; accuracy: number } | null = null;
  const screen = await withBattle(userId, battleId, now, (session) => {
    // A cast whose deadline passed was already resolved by the timer above.
    if (session.state.status !== "active" || !session.pending) return false;
    requireHumanTurn(session);
    const { group, seed, deadline: _deadline, ...choice } = session.pending;
    const score = scoreMinigame(group, seed, events);
    if (score.plausible) sample = { group, accuracy: score.accuracy };
    recordCast(session, choice.spellId);
    humanTurn(session, { type: "cast", ...choice, accuracy: score.accuracy }, now);
    return true;
  });
  if (sample) {
    const { group, accuracy } = sample as { group: MinigameGroup; accuracy: number };
    await requireDb().insert(p0MinigameResults).values({ userId, elementGroup: group, accuracy, battleId });
  }
  return screen;
}

export async function passTurn(userId: number, battleId: string, options: { summonSkill?: string; release?: boolean } = {}, now = Date.now()): Promise<BattleScreen> {
  return withBattle(userId, battleId, now, (session) => {
    requireHumanTurn(session);
    humanTurn(session, { type: "pass", ...options }, now);
    return true;
  });
}

export async function forfeitBattle(userId: number, battleId: string, now = Date.now()): Promise<BattleScreen> {
  return withBattle(userId, battleId, now, (session) => {
    if (session.state.status !== "active") return false;
    session.pending = null;
    session.state = forfeit(session.state, "a");
    return true;
  });
}

export interface BattleSummary {
  id: string;
  mode: "brawl" | "training";
  opponentType: "profile" | "system_bot";
  opponentName: string;
  opponentUserId: number | null;
  terrain: string;
  result: "won" | "lost" | "draw" | null;
  turns: number;
  createdAt: Date;
}

export async function recentBattles(userId: number, limit = 10): Promise<BattleSummary[]> {
  const rows = await requireDb().select().from(p0Battles).where(eq(p0Battles.humanId, userId)).orderBy(desc(p0Battles.createdAt)).limit(limit);
  return rows.map((r) => ({
    id: r.id,
    mode: r.mode,
    opponentType: r.opponentType,
    opponentName: (r.session as BattleSession).opponentName,
    opponentUserId: r.opponentUserId,
    terrain: r.terrain,
    result: r.winner === null ? null : r.winner === "human" ? "won" : r.winner === "opponent" ? "lost" : "draw",
    turns: r.turnsPlayed,
    createdAt: r.createdAt,
  }));
}

// ---- inbox ----

export interface InboxItem {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  read: boolean;
  createdAt: Date;
}

export async function listNotifications(userId: number, limit = 20): Promise<InboxItem[]> {
  const rows = await requireDb().select().from(p0Notifications).where(eq(p0Notifications.userId, userId)).orderBy(desc(p0Notifications.createdAt)).limit(limit);
  return rows.map((r) => ({ id: r.id, kind: r.kind, payload: r.payload as Record<string, unknown>, read: r.readAt !== null, createdAt: r.createdAt }));
}

export async function markNotificationsRead(userId: number): Promise<void> {
  const unread = await requireDb().select({ id: p0Notifications.id, readAt: p0Notifications.readAt }).from(p0Notifications).where(eq(p0Notifications.userId, userId));
  const ids = unread.filter((n) => n.readAt === null).map((n) => n.id);
  if (ids.length) await requireDb().update(p0Notifications).set({ readAt: new Date() }).where(inArray(p0Notifications.id, ids));
}
