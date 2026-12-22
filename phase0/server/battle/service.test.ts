// Battle sessions against the test database (tasks B3 to B7). No provider is
// involved anywhere in a battle, so there is nothing to fake.
import { it, expect, afterAll } from "vitest";
import { nanoid } from "nanoid";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../db";
import { appRouter } from "../routers";
import { p0AnalyticsEvents, p0Battles, p0Decks, p0MinigameResults, p0Notifications, p0ProfileSnapshots, p0Spells, p0Users } from "../../drizzle/schema";
import { BATTLE } from "../../shared/battle";
import { describeDb } from "../test/db";
import { createTestUser } from "../test/factories";
import type { TrpcContext } from "../_core/context";
import { minigameLayout, type MinigameEvent } from "./minigames";
import {
  TRAINING_OPPONENT,
  beginCast,
  currentBattle,
  forfeitBattle,
  getBattle,
  getDeck,
  listNotifications,
  markNotificationsRead,
  passTurn,
  populationMedians,
  recentBattles,
  saveDeck,
  startBattle,
  startGuidedBattle,
  submitCast,
  type BattleScreen,
  type BattleSession,
} from "./service";

const userIds: number[] = [];

async function user(nameChosen = true) {
  const u = await createTestUser({ nameChosen });
  userIds.push(u.id);
  return u;
}

async function addSpell(ownerId: number, over: Partial<typeof p0Spells.$inferInsert> = {}): Promise<string> {
  const id = nanoid(36);
  await (await getDb())!.insert(p0Spells).values({
    id,
    ownerId,
    name: `Test ${id.slice(0, 6)}`,
    element: "Wind", // the rapid-tap minigame: easy to script
    category: "Attack",
    castType: "Instant",
    tier: "Basic",
    damageMin: 10,
    damageMax: 40,
    mpCost: 10,
    willCostMin: 10,
    willCostMax: 10,
    castTimeMs: 400,
    flavorText: "f",
    loreLine: "l",
    imageUrl: "",
    generationMetadata: {},
    // Not the column default: the database clock can run ahead of this machine's.
    researchReadyAt: new Date(Date.now() - 60_000),
    ...over,
  });
  return id;
}

async function deckFor(userId: number, over: Partial<typeof p0Spells.$inferInsert> = {}) {
  const spellIds = [await addSpell(userId, over), await addSpell(userId, over), await addSpell(userId, over)];
  await saveDeck(userId, { spellIds, avatar: "ashen" });
  return spellIds;
}

/** A good human run of the rapid-tap minigame: 24 uneven taps. */
const goodTaps = (): MinigameEvent[] => Array.from({ length: 24 }, (_, i) => ({ type: "tap", t: 100 + i * 110 + (i % 3) * 9 }));

const rowOf = async (battleId: string) => (await (await getDb())!.select().from(p0Battles).where(eq(p0Battles.id, battleId)))[0];
const samplesOf = async (userId: number) => (await getDb())!.select().from(p0MinigameResults).where(eq(p0MinigameResults.userId, userId));

/** Plays the human side to the end with full-accuracy casts. */
async function playOut(userId: number, screen: BattleScreen, now: number): Promise<BattleScreen> {
  let s = screen;
  for (let i = 0; i < 60 && s.result === null; i++) {
    now += 1000;
    const option = s.view.self.castable[0];
    if (!option) {
      s = await passTurn(userId, s.id, {}, now);
      continue;
    }
    s = await beginCast(userId, s.id, { spellId: option.spellId }, now);
    if (s.minigame) s = await submitCast(userId, s.id, goodTaps(), now + 3500);
    now += 3500;
  }
  return s;
}

describeDb("battles", () => {
  afterAll(async () => {
    const db = (await getDb())!;
    if (!userIds.length) return;
    await db.delete(p0Battles).where(inArray(p0Battles.humanId, userIds));
    await db.delete(p0Decks).where(inArray(p0Decks.userId, userIds));
    await db.delete(p0ProfileSnapshots).where(inArray(p0ProfileSnapshots.userId, userIds));
    await db.delete(p0MinigameResults).where(inArray(p0MinigameResults.userId, userIds));
    await db.delete(p0Notifications).where(inArray(p0Notifications.userId, userIds));
    await db.delete(p0Spells).where(inArray(p0Spells.ownerId, userIds));
  });

  it("saves a deck of the player's own granted spells and cuts a snapshot each time", async () => {
    const me = await user();
    const other = await user();
    const mine = [await addSpell(me.id), await addSpell(me.id), await addSpell(me.id)];
    const theirs = await addSpell(other.id);
    const researching = await addSpell(me.id, { researchReadyAt: new Date(Date.now() + 3_600_000) });
    const removed = await addSpell(me.id, { removedAt: new Date() });
    // Its own base spell, so the test does not need a seeded database (CI starts empty).
    const base = await addSpell(other.id, { isPlatformSpell: true });

    expect(await getDeck(me.id)).toBeNull();
    await expect(saveDeck(me.id, { spellIds: mine.slice(0, 2), avatar: "ashen" })).rejects.toThrow(/3 to 6/);
    await expect(saveDeck(me.id, { spellIds: [mine[0], mine[0], mine[0], mine[1]], avatar: "ashen" })).rejects.toThrow(/3 to 6/);
    for (const bad of [theirs, researching, removed, "no-such-spell"]) {
      await expect(saveDeck(me.id, { spellIds: [...mine, bad], avatar: "ashen" })).rejects.toThrow(/cannot go in your deck/);
    }
    await saveDeck(me.id, { spellIds: [...mine, base], avatar: "galeborn" });
    expect(await getDeck(me.id)).toEqual({ spellIds: [...mine, base], avatar: "galeborn" });
    await saveDeck(me.id, { spellIds: mine, avatar: "ashen" });
    const snapshots = await (await getDb())!.select().from(p0ProfileSnapshots).where(eq(p0ProfileSnapshots.userId, me.id));
    expect(snapshots).toHaveLength(2);
    expect(snapshots.filter((s) => s.isActive)).toHaveLength(1);
    expect(snapshots.find((s) => s.isActive)!.aggression).toBe(0.5);
  });

  it("needs a deck to start", async () => {
    const me = await user();
    await expect(startBattle(me.id, { mode: "training" })).rejects.toThrow(/Choose a deck/);
  });

  it("runs a training battle: server-issued minigame, server-scored cast, labelled opponent, no Will in the payload", async () => {
    const me = await user();
    const [spellId] = await deckFor(me.id, { damageMin: 10, damageMax: 30 });
    const now = 1_800_000_000_000;
    let s = await startBattle(me.id, { mode: "training", terrain: "neutral_grounds", seed: 4242 }, now);
    expect(s.opponent).toEqual({ type: "system_bot", name: TRAINING_OPPONENT });
    expect(s.view.yourTurn).toBe(true);
    expect(s.deck).toHaveLength(3);
    expect(JSON.stringify(s)).not.toMatch(/will/i);
    // Starting again returns the battle already running.
    expect((await startBattle(me.id, { mode: "training" }, now)).id).toBe(s.id);
    expect((await currentBattle(me.id, now))?.id).toBe(s.id);

    await expect(submitCast(me.id, s.id, goodTaps(), now)).resolves.toMatchObject({ minigame: null });
    await expect(beginCast(me.id, s.id, { spellId: "not-in-deck" }, now)).rejects.toThrow(/cannot cast/);

    s = await beginCast(me.id, s.id, { spellId }, now + 1000);
    expect(s.minigame?.layout.group).toBe("rapid");
    const session = (await rowOf(s.id)).session as BattleSession;
    expect(s.minigame!.layout).toEqual(minigameLayout("rapid", session.pending!.seed));
    // Asking again does not reroll the minigame.
    expect((await beginCast(me.id, s.id, { spellId }, now + 1500)).minigame).toEqual(s.minigame);

    const hpBefore = s.view.opponent.hp;
    s = await submitCast(me.id, s.id, goodTaps(), now + 4500);
    expect(s.minigame).toBeNull();
    expect(hpBefore - s.view.opponent.hp).toBe(30); // 24 of 24 taps: the top of the range
    expect(s.view.yourTurn).toBe(true); // the construct has answered
    expect(s.view.events.some((e) => e.side === "b")).toBe(true);
    expect(await samplesOf(me.id)).toMatchObject([{ elementGroup: "rapid", accuracy: 1, battleId: s.id }]);

    // A forged stream scores the minimum and is not kept as a sample.
    s = await beginCast(me.id, s.id, { spellId }, now + 6000);
    const hp2 = s.view.opponent.hp;
    s = await submitCast(me.id, s.id, Array.from({ length: 24 }, (_, i) => ({ type: "tap", t: 100 + i * 100 })), now + 9000);
    expect(hp2 - s.view.opponent.hp).toBe(10);
    expect(await samplesOf(me.id)).toHaveLength(1);
    expect(JSON.stringify(s)).not.toMatch(/will/i);
  });

  it("plays a battle to the end and records it", async () => {
    const me = await user();
    await deckFor(me.id, { damageMin: 40, damageMax: 40 });
    const now = 1_800_000_000_000;
    const first = await startBattle(me.id, { mode: "training", terrain: "neutral_grounds", seed: 77 }, now);
    const s = await playOut(me.id, first, now);
    expect(s.result).toBe("won");
    expect(s.turnDeadline).toBeNull();
    const row = await rowOf(s.id);
    expect(row).toMatchObject({ status: "finished", winner: "human", opponentType: "system_bot", mode: "training", terrain: "neutral_grounds", seed: 77 });
    expect(row.endedAt).not.toBeNull();
    expect((row.turnLog as unknown[]).length).toBeGreaterThan(3);
    expect((row.humanCasts as unknown[])[0]).toMatchObject({ category: "Attack", castType: "Instant" });
    expect(await currentBattle(me.id)).toBeNull();
    await expect(passTurn(me.id, s.id)).rejects.toThrow(/over/);
    expect(await recentBattles(me.id)).toMatchObject([{ id: s.id, result: "won", opponentName: TRAINING_OPPONENT }]);
    const events = await (await getDb())!.select().from(p0AnalyticsEvents).where(eq(p0AnalyticsEvents.userId, me.id));
    expect(events.map((e) => e.eventType).sort()).toEqual(["battle_finished", "battle_started"]);
    // The stored profile learned from the battle.
    const [snapshot] = await (await getDb())!.select().from(p0ProfileSnapshots).where(and(eq(p0ProfileSnapshots.userId, me.id), eq(p0ProfileSnapshots.isActive, true)));
    expect(snapshot.sampleSize).toBe(1);
    expect(snapshot.aggression).toBeGreaterThan(0.5);
  });

  it("meets a stored profile, never the player's own, and tells its owner when it falls", async () => {
    const me = await user();
    const rival = await user();
    await deckFor(me.id, { damageMin: 40, damageMax: 40 });
    await deckFor(rival.id, { damageMin: 10, damageMax: 10 });
    const now = 1_800_000_000_000;

    const brawl = await startBattle(me.id, { mode: "brawl", terrain: "neutral_grounds" }, now);
    const brawlRow = await rowOf(brawl.id);
    expect(brawlRow.opponentUserId).not.toBe(me.id);
    if (brawl.opponent.type === "profile") expect(brawlRow.opponentSnapshotId).not.toBeNull();
    await forfeitBattle(me.id, brawl.id, now);
    expect((await rowOf(brawl.id)).winner).toBe("opponent");

    await expect(startBattle(me.id, { mode: "brawl", rematchUserId: me.id }, now)).rejects.toThrow(/no deck/);
    const first = await startBattle(me.id, { mode: "brawl", rematchUserId: rival.id, terrain: "neutral_grounds", seed: 9 }, now);
    expect(first.opponent).toEqual({ type: "profile", name: rival.username });
    const s = await playOut(me.id, first, now);
    expect(s.result).toBe("won");
    expect(await listNotifications(rival.id)).toMatchObject([{ kind: "profile_defeated", read: false, payload: { battleId: s.id, byUserId: me.id, byName: me.username } }]);
    await markNotificationsRead(rival.id);
    expect((await listNotifications(rival.id))[0].read).toBe(true);
    expect(await listNotifications(me.id)).toEqual([]);
    // Another player's battle is not readable.
    await expect(getBattle(rival.id, s.id)).rejects.toThrow(/does not exist/);
  });

  it("does not show other players a name the player never chose", async () => {
    const me = await user(false);
    const foe = await user(false);
    await deckFor(me.id, { damageMin: 40 });
    await deckFor(foe.id);
    let s = await startBattle(me.id, { mode: "brawl", rematchUserId: foe.id });
    expect(JSON.stringify(s)).not.toContain(foe.username);
    s = await playOut(me.id, s, s.serverNow);
    if (s.result === "won") expect((await listNotifications(foe.id))[0].payload.byName).toBe("A nameless mage");
  });

  it("keeps spells of a tier the player has not reached out of the deck", async () => {
    const u = await user();
    const ids = [await addSpell(u.id), await addSpell(u.id), await addSpell(u.id, { tier: "Mega", damageMin: 141, damageMax: 200 })];
    await expect(saveDeck(u.id, { spellIds: ids, avatar: "ashen" })).rejects.toThrow(/cannot go in your deck/);
  });

  it("gives a new player a first battle: a starter deck with their own spells in it, neutral ground, a weakened construct", async () => {
    const db = (await getDb())!;
    const keeper = await user();
    const starters = ["Ember Lance", "Ice Shard", "Gale Slash", "Stone Fist", "Radiant Strike"];
    const have = await db.select({ name: p0Spells.name }).from(p0Spells).where(and(eq(p0Spells.isPlatformSpell, true), inArray(p0Spells.name, starters)));
    for (const name of starters) if (!have.some((h) => h.name === name)) await addSpell(keeper.id, { name, isPlatformSpell: true });
    const u = await user();
    const own = await addSpell(u.id);
    await addSpell(u.id, { researchReadyAt: new Date(Date.now() + 3_600_000) });

    const s = await startGuidedBattle(u.id, "tidecaller");
    expect(s).toMatchObject({ guided: true, mode: "training", opponent: { type: "system_bot" }, view: { terrain: { key: "neutral_grounds" }, self: { maxHp: 95 }, opponent: { maxHp: 85 }, turn: 1, yourTurn: true } });
    const deck = (await getDeck(u.id))!;
    expect(deck.avatar).toBe("tidecaller");
    expect(deck.spellIds).toHaveLength(5);
    expect(deck.spellIds[0]).toBe(own);
    // A second tap opens the same battle and leaves the deck alone.
    expect((await startGuidedBattle(u.id, "ashen")).id).toBe(s.id);
    expect(await getDeck(u.id)).toEqual(deck);
  });

  it("opens one battle when start is tapped twice at once", async () => {
    const u = await user();
    await deckFor(u.id);
    const screens = await Promise.all([1, 2, 3, 4].map(() => startBattle(u.id, { mode: "training" })));
    expect(new Set(screens.map((s) => s.id)).size).toBe(1);
    expect(await (await getDb())!.select().from(p0Battles).where(eq(p0Battles.humanId, u.id))).toHaveLength(1);
  });

  it("two reads that settle the same expired timer both get the battle", async () => {
    const u = await user();
    await deckFor(u.id);
    const s = await startBattle(u.id, { mode: "training" });
    const later = s.serverNow + BATTLE.turnMs + 1000;
    const [a, b] = await Promise.all([getBattle(u.id, s.id, later), getBattle(u.id, s.id, later)]);
    expect(a.view.turn).toBe(b.view.turn);
    expect((await rowOf(s.id)).version).toBe(1);
  });

  it("never fields a banned mage, and leaves out spells taken down since the deck was saved", async () => {
    const db = (await getDb())!;
    const me = await user();
    await deckFor(me.id);
    const foe = await user();
    const spells = [...(await deckFor(foe.id)), await addSpell(foe.id)];
    await saveDeck(foe.id, { spellIds: spells, avatar: "ashen" });
    const rematch = async () => {
      const s = await startBattle(me.id, { mode: "brawl", rematchUserId: foe.id });
      const deck = ((await rowOf(s.id)).session as BattleSession).state.b.deck.map((x) => x.id);
      await forfeitBattle(me.id, s.id);
      return deck;
    };

    await db.update(p0Spells).set({ removedAt: new Date() }).where(eq(p0Spells.id, spells[0]));
    expect(await rematch()).toEqual(spells.slice(1));
    await db.update(p0Spells).set({ removedAt: new Date() }).where(eq(p0Spells.id, spells[1]));
    await expect(rematch()).rejects.toThrow(/no deck to fight/);
    await db.update(p0Spells).set({ removedAt: null }).where(inArray(p0Spells.id, spells));
    await db.update(p0Users).set({ bannedAt: new Date() }).where(eq(p0Users.id, foe.id));
    await expect(rematch()).rejects.toThrow(/no deck to fight/);
  });

  it("enforces the turn timer, the auto-resolve window and the forfeit window", async () => {
    const me = await user();
    const [spellId] = await deckFor(me.id, { damageMin: 10, damageMax: 30 });
    const now = 1_800_000_000_000;
    let s = await startBattle(me.id, { mode: "training", terrain: "neutral_grounds", seed: 31 }, now);

    // Under 5 seconds left: no minigame, mid-range damage, no sample.
    const hp = s.view.opponent.hp;
    s = await beginCast(me.id, s.id, { spellId }, now + BATTLE.turnMs - 2000);
    expect(s.minigame).toBeNull();
    expect(hp - s.view.opponent.hp).toBe(20);
    expect(await samplesOf(me.id)).toHaveLength(0);

    // Timer expired: a random Instant at minimum damage is cast for the player.
    const t1 = now + BATTLE.turnMs - 2000;
    const hp2 = s.view.opponent.hp;
    s = await getBattle(me.id, s.id, t1 + BATTLE.turnMs + 1000);
    expect(s.view.events.some((e) => e.type === "timeout" && e.side === "a")).toBe(true);
    expect(hp2 - s.view.opponent.hp).toBe(10);

    // Silent for the forfeit window as well: the battle is lost.
    const t2 = t1 + BATTLE.turnMs + 1000;
    s = await getBattle(me.id, s.id, t2 + BATTLE.turnMs + BATTLE.forfeitMs + 1000);
    expect(s.result).toBe("lost");
    expect((await rowOf(s.id)).status).toBe("finished");
  });

  it("recomputes population medians from stored results", async () => {
    const me = await user();
    const db = (await getDb())!;
    await db.delete(p0MinigameResults).where(eq(p0MinigameResults.elementGroup, "sequence"));
    expect((await populationMedians(Date.now(), true)).sequence).toBe(0.6);
    await db.insert(p0MinigameResults).values([0.2, 0.9, 0.8].map((accuracy) => ({ userId: me.id, elementGroup: "sequence", accuracy })));
    expect((await populationMedians(Date.now(), true)).sequence).toBe(0.8);
  });

  it("is closed to anyone without a session, and has no field for a client score", async () => {
    const ctx = (u: TrpcContext["user"]) =>
      ({ req: { headers: {}, ip: "203.0.113.9" }, res: { getHeader: () => undefined, setHeader: () => {} }, user: u, sessionId: nanoid(32), ip: "203.0.113.9", device: { deviceId: null, fingerprint: null, ip: null } }) as unknown as TrpcContext;
    const anon = appRouter.createCaller(ctx(null));
    await expect(anon.battles.start({ mode: "training" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.battles.deck()).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    const me = await user();
    const [spellId] = await deckFor(me.id, { damageMin: 10, damageMax: 30 });
    const caller = appRouter.createCaller(ctx(me));
    const started = await caller.battles.start({ mode: "training" });
    await caller.battles.beginCast({ battleId: started.id, spellId });
    const hp = started.view.opponent.hp;
    // An accuracy sent alongside is ignored: with no events the cast lands at the minimum.
    const after = await caller.battles.submitCast({ battleId: started.id, events: [], accuracy: 1 } as never);
    // The minimum is 10, up to 13 on ground that favours it; a full-accuracy cast lands for 25 or more anywhere.
    expect(hp - after.view.opponent.hp).toBeLessThan(15);
    await expect(caller.battles.get({ battleId: "missing" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.battles.saveDeck({ spellIds: [spellId, "x", "y"], avatar: "ashen" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await caller.battles.forfeit({ battleId: started.id });
  });
});
