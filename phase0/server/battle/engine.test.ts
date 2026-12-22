// Scenario tests per mechanic (Build Plan 16, task B1). No database, no providers.
import { describe, it, expect } from "vitest";
import { CAST_TYPES, CATEGORIES, ELEMENTS } from "../../shared/taxonomy";
import { BATTLE_CONFIG, TERRAIN_KEYS, type TerrainKey } from "./config";
import * as engine from "./engine";
import { BattleError, willBand } from "./engine";
import { toBattleView } from "./view";
import type { BattleAction, BattleSpell, BattleState, CombatantInit, Side } from "./types";

// The scenarios pin the numbers they were written against, so retuning config.ts
// through the harness does not rewrite the mechanics tests.
const CFG = {
  ...BATTLE_CONFIG,
  maxTurns: 40,
  willCost: { ...BATTLE_CONFIG.willCost, battleScale: 1 },
  interruption: { ...BATTLE_CONFIG.interruption, thresholdScale: 1 },
  trap: { ...BATTLE_CONFIG.trap, power: 1, shieldTurns: 0 },
  effects: {
    ...BATTLE_CONFIG.effects,
    regenHp: 0.75,
    regenMp: 0.75,
    drainScale: 1,
    hybridShare: 0.6,
    defense: [0.2, 0.5] as readonly [number, number],
    debuff: [0.15, 0.4] as readonly [number, number],
    buff: [0.15, 0.4] as readonly [number, number],
    shieldTurns: 1,
    debuffTurns: 2,
    buffTurns: 2,
  },
};
const createBattle = (init: Parameters<typeof engine.createBattle>[0]) => engine.createBattle(init, CFG);
const resolveTurn = (s: BattleState, action: BattleAction) => engine.resolveTurn(s, action, CFG);
const forfeit = (s: BattleState, side: Side) => engine.forfeit(s, side, CFG);
const mpCostOf = (s: BattleState, sp: BattleSpell) => engine.mpCostOf(s, sp, CFG);
const castableSpells = (s: BattleState) => engine.castableSpells(s, CFG);

function spell(id: string, over: Partial<BattleSpell> = {}): BattleSpell {
  return {
    id,
    name: id,
    element: "Arcane",
    category: "Attack",
    secondaryCategory: null,
    castType: "Instant",
    tier: "Basic",
    damageMin: 30,
    damageMax: 30,
    mpCost: 10,
    willCostMin: 10,
    willCostMax: 10,
    castTimeMs: 500,
    scalingFactor: null,
    mpModifier: null,
    interruptionThreshold: null,
    maintenanceCostPerTurn: null,
    drainRatio: null,
    ...over,
  };
}

const mage = (deck: BattleSpell[], over: Partial<CombatantInit> = {}): CombatantInit => ({ name: "Mage", hp: 100, mp: 100, willCapacity: 100, deck, ...over });

function start(aDeck: BattleSpell[], bDeck: BattleSpell[], o: { terrain?: TerrainKey; first?: Side; a?: Partial<CombatantInit>; b?: Partial<CombatantInit> } = {}) {
  return createBattle({ seed: 7, terrain: o.terrain ?? "neutral_grounds", first: o.first ?? "a", a: mage(aDeck, o.a), b: mage(bDeck, o.b) });
}

const cast = (s: BattleState, spellId: string, accuracy = 1, extra: Partial<Extract<BattleAction, { type: "cast" }>> = {}) =>
  resolveTurn(s, { type: "cast", spellId, accuracy, ...extra });
const pass = (s: BattleState, extra: { summonSkill?: string; release?: boolean } = {}) => resolveTurn(s, { type: "pass", ...extra });
const events = (s: BattleState, type: string) => s.log.filter((e) => e.type === type);
/** Tests reach into the hidden state directly; a copy keeps the engine's input untouched. */
const edit = (s: BattleState, f: (draft: BattleState) => void) => {
  const copy = structuredClone(s);
  f(copy);
  return copy;
};

const bolt = spell("bolt");
const ranged = spell("ranged", { damageMin: 20, damageMax: 30 });

describe("turns, damage and the win check", () => {
  it("maps minigame accuracy onto the damage range and spends MP", () => {
    let s = start([ranged], [ranged]);
    s = cast(s, "ranged", 1);
    expect(s.b.hp).toBe(70);
    expect(s.a.mp).toBe(90);
    expect(s.active).toBe("b");
    s = cast(s, "ranged", 0);
    expect(s.a.hp).toBe(80);
    s = cast(s, "ranged", 0.5);
    expect(s.b.hp).toBe(45);
  });

  it("clamps an out-of-range accuracy", () => {
    const s = cast(start([ranged], [ranged]), "ranged", 9);
    expect(s.b.hp).toBe(70);
  });

  it("is pure and replays exactly from seed and actions", () => {
    const run = () => {
      let s = createBattle({ seed: 99, a: mage([ranged]), b: mage([ranged]) });
      for (let i = 0; i < 4; i++) s = cast(s, "ranged", 0.3 * i);
      return s;
    };
    expect(run()).toEqual(run());
    const s = start([ranged], [ranged]);
    const before = JSON.stringify(s);
    cast(s, "ranged");
    expect(JSON.stringify(s)).toBe(before);
  });

  it("ends the battle at zero HP and refuses further turns", () => {
    let s = start([spell("nuke", { damageMin: 40, damageMax: 40 })], [bolt], { b: { hp: 40 } });
    s = cast(s, "nuke");
    expect(s.status).toBe("finished");
    expect(s.winner).toBe("a");
    expect(events(s, "battle_end")).toHaveLength(1);
    expect(() => pass(s)).toThrow(BattleError);
  });

  it("refuses a spell the caster cannot pay for or does not own", () => {
    const s = start([bolt], [bolt], { a: { mp: 5 } });
    expect(castableSpells(s)).toEqual([]);
    expect(() => cast(s, "bolt")).toThrow("not_enough_mp");
    expect(() => cast(s, "nope")).toThrow("unknown_spell");
  });

  it("times out into a random Instant at minimum damage, and forfeits", () => {
    const charged = spell("charged", { castType: "Charged", damageMin: 30, damageMax: 40 });
    let s = start([ranged, charged], [bolt]);
    s = resolveTurn(s, { type: "timeout" });
    expect(s.b.hp).toBe(80);
    expect(events(s, "timeout")).toHaveLength(1);
    const f = forfeit(s, "b");
    expect(f.winner).toBe("a");
  });

  it("stops at the turn limit and gives the win to the healthier side", () => {
    let s = start([bolt], [bolt], { a: { hp: 500 }, b: { hp: 500 } });
    s = cast(s, "bolt");
    while (s.status === "active") s = pass(s);
    expect(s.turn).toBe(CFG.maxTurns);
    expect(s.winner).toBe("a");
  });

  it("ends as soon as neither side can cast again, but not while something is still working", () => {
    let s = start([bolt], [bolt], { a: { mp: 15 }, b: { mp: 9 } });
    s = cast(s, "bolt"); // 15 - 10 leaves 5, and the foe never had enough
    expect(s).toMatchObject({ status: "finished", winner: "a" });
    expect(s.log.at(-1)).toMatchObject({ type: "battle_end", reason: "exhausted" });

    const slow = spell("slow", { castType: "Charged", interruptionThreshold: 99 });
    s = start([slow], [bolt], { a: { mp: 15 }, b: { mp: 9 } });
    s = cast(s, "slow");
    expect(s.status).toBe("active");
    s = pass(s); // the charge is released, and then nothing is left
    expect(s.b.hp).toBeLessThan(100);
    expect(s).toMatchObject({ status: "finished", winner: "a" });
  });
});

describe("Will", () => {
  it("places the band edges where the Master Doc puts them", () => {
    const band = (will: number) => willBand({ will, willCapacity: 100 });
    expect([band(100), band(60), band(59), band(30), band(29), band(16), band(15), band(6), band(5), band(0)]).toEqual([
      "sharp", "sharp", "steady", "steady", "strained", "strained", "failing", "failing", "broken", "broken",
    ]);
    // A percentage of capacity: a veteran with the same current Will is worse off.
    expect(willBand({ will: 100, willCapacity: 400 })).toBe("strained");
  });

  it("knocks a cast off in Failing and fails it in Broken, MP spent both times", () => {
    const heavy = spell("heavy", { damageMin: 20, damageMax: 30, willCostMin: 30, willCostMax: 30 });
    let s = start([heavy], [bolt], { b: { hp: 500 } });
    s = pass(cast(s, "heavy")); // 70, sharp
    s = pass(cast(s, "heavy")); // 40, steady
    expect(events(s, "feedback")).toHaveLength(0);
    const hpBefore = s.b.hp;
    const mpBefore = s.a.mp;
    s = cast(s, "heavy"); // 10, failing
    expect(hpBefore - s.b.hp).toBe(26); // ceiling cut to 20 + 10 * 0.6
    expect(mpBefore - s.a.mp).toBe(12); // 10 * 1.15
    expect(events(s, "knockoff")).toHaveLength(1);
    s = pass(s);
    const hp2 = s.b.hp;
    s = cast(s, "heavy"); // 0, broken
    expect(s.b.hp).toBe(hp2);
    expect(s.a.mp).toBe(mpBefore - 12 - 10);
    expect(events(s, "cast_failed")).toHaveLength(1);
    expect(events(s, "feedback").map((e) => [e.band, e.visibleTo])).toEqual([["failing", "a"], ["broken", "a"]]);
  });

  it("gives feedback on every cast that leaves the caster Strained", () => {
    let s = start([bolt], [bolt]);
    s = edit(s, (d) => void (d.a.will = 45));
    s = pass(cast(s, "bolt")); // 35
    s = pass(cast(s, "bolt")); // 25, strained
    s = cast(s, "bolt"); // 15... failing
    expect(events(s, "feedback").map((e) => e.band)).toEqual(["strained", "failing"]);
  });

  it("costs less for Physical, more for Hybrid, less with proficiency", () => {
    const will = (over: Partial<BattleSpell>) => cast(start([spell("x", over)], [bolt]), "x").a.will;
    expect(will({})).toBe(90);
    expect(will({ category: "Physical" })).toBe(92);
    expect(will({ category: "Hybrid", secondaryCategory: "Debuff" })).toBe(88);
    expect(will({ proficiencyTier: 5 })).toBe(95);
  });
});

describe("Charged", () => {
  const charged = spell("charged", { castType: "Charged", interruptionThreshold: 20 });

  it("builds for a turn and releases amplified at the caster's next turn", () => {
    let s = start([charged], [bolt]);
    s = cast(s, "charged");
    expect(s.b.hp).toBe(100);
    expect(s.a.charging?.spellId).toBe("charged");
    s = pass(s);
    expect(s.b.hp).toBe(52); // 30 * 1.6
    expect(s.a.charging).toBeNull();
    expect(s.active).toBe("a"); // the caster still acts on the release turn
  });

  it("loses the charge to a single hit above the threshold, with a Will penalty", () => {
    let s = start([charged], [bolt]);
    s = cast(s, "charged");
    s = cast(s, "bolt");
    expect(s.a.charging).toBeNull();
    expect(s.b.hp).toBe(100);
    expect(s.a.will).toBe(85); // 10 for the cast, 5 for a Basic interruption
    expect(events(s, "interrupted")).toHaveLength(1);
    expect(events(s, "charge_released")).toHaveLength(0);
  });

  it("keeps the charge through a hit at or under the threshold", () => {
    let s = start([charged], [spell("tap", { damageMin: 20, damageMax: 20 })]);
    s = cast(cast(s, "charged"), "tap");
    expect(s.b.hp).toBe(52);
  });
});

describe("Continuous and Channeled", () => {
  const wave = spell("wave", { castType: "Continuous", scalingFactor: 5, mpModifier: 0, interruptionThreshold: 20, maintenanceCostPerTurn: 4 });

  it("deals variable damage that grows with turns maintained", () => {
    let s = start([wave], [bolt], { b: { hp: 500 } });
    s = cast(s, "wave");
    expect(s.b.hp).toBe(470);
    s = pass(s);
    expect(s.b.hp).toBe(435); // 30 + 1 * 5
    expect(s.a.mp).toBe(86); // maintenance
    expect(s.a.will).toBe(88); // maintenance drains Will too
    s = pass(pass(s));
    expect(s.b.hp).toBe(395); // 30 + 2 * 5
  });

  it("adds the MP share term and the Will penalty of the damage formula", () => {
    const fed = spell("fed", { castType: "Continuous", scalingFactor: 0, mpModifier: 10, maintenanceCostPerTurn: 0 });
    let s = start([fed], [bolt], { b: { hp: 500 } });
    s = edit(s, (d) => void (d.a.mp = 60));
    s = cast(s, "fed");
    expect(s.b.hp).toBe(465); // 30 + (50 / 100) * 10
    s = edit(s, (d) => void (d.a.will = 27));
    s = pass(s); // 25 after upkeep: strained, so 30 + 5 - 6
    expect(s.b.hp).toBe(436);
  });

  it("can be released, and is replaced by a second sustained spell", () => {
    let s = start([wave, spell("other", { castType: "Continuous" })], [bolt], { b: { hp: 500 } });
    s = pass(cast(s, "wave"));
    s = cast(s, "other");
    expect(s.a.sustained?.spellId).toBe("other");
    s = pass(s);
    s = pass(s, { release: true });
    expect(s.a.sustained).toBeNull();
    expect(events(s, "sustain_ended").map((e) => e.reason)).toEqual(["replaced", "released"]);
  });

  it("breaks on a hit above the threshold", () => {
    let s = start([wave], [bolt]);
    s = cast(cast(s, "wave"), "bolt");
    expect(s.a.sustained).toBeNull();
    expect(s.b.hp).toBe(70);
    expect(s.a.will).toBe(85);
  });

  it("breaks when Will drops to Failing", () => {
    let s = start([wave, spell("drainer", { willCostMin: 25, willCostMax: 25 })], [bolt], { b: { hp: 500 } });
    s = pass(cast(s, "wave"));
    s = edit(s, (d) => void (d.a.will = 40));
    s = cast(s, "drainer");
    expect(s.a.sustained).toBeNull();
    expect(events(s, "sustain_ended").at(-1)?.reason).toBe("focus");
  });

  it("ends when the caster cannot pay maintenance", () => {
    let s = start([wave], [bolt], { a: { mp: 12 } });
    s = pass(cast(s, "wave")); // 12 - 10, then 2 < 4
    expect(s.a.sustained).toBeNull();
    expect(events(s, "sustain_ended").at(-1)?.reason).toBe("mp");
  });

  const cascade = spell("cascade", { castType: "Channeled", scalingFactor: 0, mpModifier: 0, interruptionThreshold: 20, maintenanceCostPerTurn: 4 });

  it("Channeled charges first, then sustains at a higher ceiling", () => {
    let s = start([cascade], [spell("tap", { damageMin: 5, damageMax: 5 })], { b: { hp: 500 } });
    s = cast(s, "cascade");
    expect(s.b.hp).toBe(500);
    s = cast(s, "tap");
    expect(s.b.hp).toBe(462); // 30 * 1.25, rounded
    expect(s.a.sustained?.spellId).toBe("cascade");
    s = pass(pass(s));
    expect(s.b.hp).toBe(424);
  });

  it("Channeled interrupted loses the charge and takes a backlash", () => {
    let s = start([cascade], [bolt]);
    s = cast(cast(s, "cascade"), "bolt");
    expect(s.a.charging).toBeNull();
    expect(s.a.hp).toBe(65); // 30 from the hit, 5 from the collapsed channel
    expect(events(s, "backlash")[0].reason).toBe("collapsed_channel");
  });
});

describe("categories", () => {
  it("Defense shields the caster for the opponent's next turn only", () => {
    let s = start([spell("ward", { category: "Defense", damageMin: 40, damageMax: 40 })], [bolt]);
    s = cast(cast(s, "ward"), "bolt");
    expect(s.a.hp).toBe(85); // top of the range: 50% off
    s = cast(pass(s), "bolt");
    expect(s.a.hp).toBe(55);
  });

  it("Regen heals, and quietly restores Will without logging it", () => {
    let s = start([spell("mend", { category: "Regen", damageMin: 40, damageMax: 40 })], [bolt], { first: "b" });
    s = cast(s, "bolt");
    s = edit(s, (d) => void (d.a.will = 40));
    s = cast(s, "mend");
    expect(s.a.hp).toBe(100);
    expect(s.a.will).toBe(62); // 40 - 10 + 40 * 0.8
    expect(JSON.stringify(s.log)).not.toMatch(/will/i);
  });

  it("Regen can restore MP instead", () => {
    let s = start([spell("well", { category: "Regen", damageMin: 40, damageMax: 40, restores: "mp" })], [bolt], { a: { mp: 50 } });
    s = edit(s, (d) => void (d.a.mp = 30));
    expect(cast(s, "well").a.mp).toBe(50); // 30 - 10 + 30
  });

  it("Debuff weakens the opponent's damage for two of their turns", () => {
    let s = start([spell("bind", { category: "Debuff", damageMin: 40, damageMax: 40 }), bolt], [bolt], { a: { hp: 300 } });
    s = cast(cast(s, "bind"), "bolt");
    expect(s.a.hp).toBe(282); // 40% off
    s = cast(pass(s), "bolt");
    expect(s.a.hp).toBe(264);
    s = cast(pass(s), "bolt");
    expect(s.a.hp).toBe(234);
  });

  it("Debuff can cut accuracy or Will instead", () => {
    const blind = spell("blind", { category: "Debuff", damageMin: 40, damageMax: 40, debuffKind: "accuracy" });
    let s = cast(cast(start([blind], [ranged]), "blind"), "ranged", 1);
    expect(s.a.hp).toBe(74); // accuracy 0.6: 20 + 6
    const sap = spell("sap", { category: "Debuff", damageMin: 40, damageMax: 40, debuffKind: "will" });
    s = cast(start([sap], [bolt]), "sap");
    expect(s.b.will).toBe(80);
  });

  it("Buff raises the caster's damage for two of their turns", () => {
    let s = start([spell("focus", { category: "Buff", damageMin: 40, damageMax: 40 }), bolt], [bolt], { b: { hp: 500 } });
    s = pass(cast(s, "focus"));
    s = pass(cast(s, "bolt"));
    s = pass(cast(s, "bolt"));
    expect(s.b.hp).toBe(416); // 42 twice
    s = cast(s, "bolt");
    expect(s.b.hp).toBe(386);
  });

  it("Drain returns its ratio of the damage dealt", () => {
    let s = start([spell("leech", { category: "Drain", drainRatio: 0.5 })], [bolt], { first: "b" });
    s = cast(cast(s, "bolt"), "leech");
    expect(s.b.hp).toBe(70);
    expect(s.a.hp).toBe(85);
  });

  it("Hybrid applies both halves at a reduced share", () => {
    let s = start([spell("surge", { category: "Hybrid", secondaryCategory: "Regen" })], [bolt], { first: "b" });
    s = cast(cast(s, "bolt"), "surge");
    expect(s.b.hp).toBe(82); // 30 * 0.6
    expect(s.a.hp).toBe(84); // 70 + 30 * 0.6 * 0.75, rounded
  });

  it("Physical strikes like an attack", () => {
    expect(cast(start([spell("fist", { category: "Physical" })], [bolt]), "fist").b.hp).toBe(70);
  });
});

describe("battle-side tuning", () => {
  it("scales a trap's effect, a slow spell's threshold and a Drain's return, and keeps a Defense trap's shield up", () => {
    const tuned = { ...CFG, trap: { ...CFG.trap, power: 1.5, shieldTurns: 1 }, interruption: { ...CFG.interruption, thresholdScale: 2 }, effects: { ...CFG.effects, drainScale: 0.5 } };
    const play = (s: BattleState, id: string, cfg = tuned) => engine.resolveTurn(s, { type: "cast", spellId: id, accuracy: 0.5 }, cfg);
    const ward = spell("ward", { category: "Defense", castType: "Trap", damageMin: 40, damageMax: 40 });
    const first = (cfg: typeof tuned) => play(play(start([ward], [bolt]), "ward", cfg), "bolt", cfg);
    expect(first(CFG as typeof tuned).a.hp).toBe(85); // 30 * (1 - 0.5)
    const s = first(tuned);
    expect(s.a.hp).toBe(92); // 30 * (1 - 0.75), rounded
    expect(s.a.effects.some((x) => x.kind === "shield")).toBe(true);

    const slow = spell("slow", { castType: "Charged", interruptionThreshold: 20 });
    const hitWhileCharging = (cfg: typeof tuned) => play(play(start([slow], [bolt]), "slow", cfg), "bolt", cfg).log.some((e) => e.type === "interrupted");
    expect([hitWhileCharging(CFG as typeof tuned), hitWhileCharging(tuned)]).toEqual([true, false]);

    const leech = spell("leech", { category: "Drain", drainRatio: 0.5 });
    const after = (cfg: typeof tuned) => play(play(start([leech], [bolt], { first: "b" }), "bolt", cfg), "leech", cfg).a.hp;
    expect([after(CFG as typeof tuned), after(tuned)]).toEqual([85, 78]);
  });
});

describe("traps", () => {
  const veil = spell("veil", { category: "Defense", castType: "Trap", damageMin: 40, damageMax: 40 });

  it("a Defense trap answers the next attack, once, without using a turn", () => {
    let s = start([veil], [bolt]);
    s = cast(s, "veil");
    expect(s.a.trap?.spellId).toBe("veil");
    s = cast(s, "bolt");
    expect(s.a.hp).toBe(85);
    expect(s.a.trap).toBeNull();
    expect(events(s, "trap_triggered")).toHaveLength(1);
    s = cast(pass(s), "bolt");
    expect(s.a.hp).toBe(55);
  });

  it("a Defense trap can protect a charge from interruption (Master Doc 5.2)", () => {
    const charged = spell("charged", { castType: "Charged", interruptionThreshold: 20 });
    let s = start([veil, charged], [bolt]);
    s = pass(cast(s, "veil"));
    s = cast(cast(s, "charged"), "bolt"); // 15 lands, under the threshold
    expect(events(s, "interrupted")).toHaveLength(0);
    expect(s.b.hp).toBe(52);
  });

  it("a hidden trap costs more, shows nothing to the opponent, and is revealed once it fires", () => {
    const hidden = { ...veil, trap: { visibility: "hidden", trigger: "on_opponent_attack" } as const };
    let s = start([hidden], [bolt]);
    expect(mpCostOf(s, hidden)).toBe(13);
    s = cast(s, "veil");
    expect(s.a.will).toBe(88); // 100 - 10 * 1.25, rounded
    const seen = toBattleView(s, "b");
    expect(seen.opponent.trapSet).toBe(false);
    expect(seen.events.filter((e) => e.type === "cast" || e.type === "trap_set")).toHaveLength(0);
    expect(toBattleView(s, "a").self.trapSpellId).toBe("veil");
    s = cast(s, "bolt");
    expect(toBattleView(s, "b").events.some((e) => e.type === "trap_triggered" && e.name === "veil")).toBe(true);
  });

  it("a visible trap is shown as set, except in the Shadow Labyrinth", () => {
    expect(toBattleView(cast(start([veil], [bolt]), "veil"), "b").opponent.trapSet).toBe(true);
    expect(toBattleView(cast(start([veil], [bolt], { terrain: "shadow_labyrinth" }), "veil"), "b").opponent.trapSet).toBe(false);
  });

  it("is dispelled by an opponent Debuff before it triggers", () => {
    let s = start([veil], [spell("bind", { category: "Debuff" }), bolt]);
    s = cast(cast(s, "veil"), "bind");
    expect(s.a.trap).toBeNull();
    expect(events(s, "trap_dispelled")).toHaveLength(1);
    s = cast(pass(s), "bolt");
    expect(s.a.hp).toBe(70);
  });

  it("a Buff trap amplifies the caster's next offensive cast only", () => {
    const rune = spell("rune", { category: "Buff", castType: "Trap", damageMin: 40, damageMax: 40 });
    let s = start([rune, bolt], [bolt], { b: { hp: 500 } });
    s = pass(cast(s, "rune"));
    s = pass(cast(s, "bolt"));
    expect(s.b.hp).toBe(458);
    s = cast(s, "bolt");
    expect(s.b.hp).toBe(428);
  });

  it("holds one trap at a time", () => {
    const second = spell("second", { category: "Defense", castType: "Trap" });
    let s = start([veil, second], [bolt]);
    s = cast(pass(cast(s, "veil")), "second");
    expect(s.a.trap?.spellId).toBe("second");
  });
});

describe("summons", () => {
  const root = spell("root", { category: "Summon", castType: "Continuous", interruptionThreshold: 25, maintenanceCostPerTurn: 4 });
  const controlled = {
    ...root,
    summon: {
      name: "Hound",
      hp: 40,
      attackRating: 10,
      element: "Shadow",
      mode: "controlled",
      skills: [
        { key: "bite", name: "Bite", directive: "attack" },
        { key: "ward", name: "Ward", directive: "defend" },
      ],
    } as const,
  } satisfies BattleSpell;

  it("an autonomous summon acts every turn and drains MP and Will", () => {
    let s = start([root], [spell("tap", { damageMin: 5, damageMax: 5 })]);
    s = cast(s, "root");
    expect(s.a.summon?.directive).toBe("attack");
    expect(s.b.hp).toBe(90);
    expect(s.a.mp).toBe(88); // cast 10, skill 2
    s = pass(pass(s));
    expect(s.b.hp).toBe(80);
    expect(s.a.mp).toBe(82); // maintenance 4, skill 2
    expect(s.a.will).toBe(86); // cast 10, skill 1, maintenance 2, skill 1
  });

  it("refuses a directive the summon's skills do not offer", () => {
    expect(() => cast(start([root], [bolt]), "root", 1, { directive: "support" })).toThrow("bad_directive");
  });

  it("a controlled summon idles without a command and guards on one", () => {
    let s = start([controlled], [bolt]);
    s = cast(s, "root");
    expect(events(s, "summon_idle")).toHaveLength(1);
    expect(s.b.hp).toBe(100);
    s = pass(s);
    s = pass(s, { summonSkill: "ward" });
    s = cast(s, "bolt");
    expect(s.a.hp).toBe(85);
    expect(s.a.summon?.hp).toBe(25);
    s = pass(s, { summonSkill: "bite" });
    expect(s.b.hp).toBe(90);
  });

  it("dissipates when the caster runs out of MP", () => {
    let s = start([root], [spell("tap", { damageMin: 5, damageMax: 5 })]);
    s = cast(s, "root");
    s = edit(s, (d) => void (d.a.mp = 5));
    s = pass(pass(s)); // 1 MP left: idle
    expect(s.a.summon).not.toBeNull();
    s = pass(pass(s));
    expect(s.a.summon).toBeNull();
    expect(events(s, "summon_gone").at(-1)?.reason).toBe("mp");
  });

  it("becomes unstable when the caster's Will is Failing", () => {
    let s = start([root], [spell("tap", { damageMin: 5, damageMax: 5 })], { b: { hp: 500 } });
    s = cast(s, "root");
    s = edit(s, (d) => void (d.a.will = 17));
    s = pass(s);
    expect(s.a.summon?.unstable).toBe(true);
    expect(events(s, "summon_unstable")).toHaveLength(1);
    const hpA = s.a.hp;
    const hpB = s.b.hp;
    s = pass(s);
    // Half damage, on the opponent or, by backlash, on the caster.
    expect(hpA - s.a.hp + (hpB - s.b.hp)).toBe(5);
  });

  it("can be targeted and destroyed, or broken through the caster", () => {
    let s = start([root], [bolt]);
    s = cast(cast(s, "root"), "bolt", 1, { target: "summon" });
    expect(s.a.summon?.hp).toBe(10);
    expect(s.a.hp).toBe(100);
    s = cast(pass(s), "bolt", 1, { target: "summon" });
    expect(s.a.summon).toBeNull();
    s = cast(cast(start([root], [bolt]), "root"), "bolt"); // 30 on the caster, over 25
    expect(s.a.summon).toBeNull();
    expect(events(s, "summon_gone")[0].reason).toBe("interrupted");
  });

  it("one summon at a time", () => {
    let s = start([root, { ...root, id: "root2" }], [spell("tap", { damageMin: 5, damageMax: 5 })]);
    s = cast(pass(cast(s, "root")), "root2");
    expect(s.a.summon?.spellId).toBe("root2");
    expect(events(s, "summon_gone")[0].reason).toBe("replaced");
  });
});

describe("terrain", () => {
  const of = (element: BattleSpell["element"], over: Partial<BattleSpell> = {}) => spell("x", { element, damageMin: 20, damageMax: 20, ...over });
  const dealt = (terrain: TerrainKey, s: BattleSpell) => 100 - cast(start([s], [bolt], { terrain }), "x").b.hp;

  it("amplifies its own element and opposes the listed ones, in damage and MP", () => {
    expect(dealt("volcanic_rift", of("Fire"))).toBe(23);
    expect(dealt("volcanic_rift", of("Water"))).toBe(17);
    expect(dealt("volcanic_rift", of("Arcane"))).toBe(20);
    expect(dealt("neutral_grounds", of("Fire"))).toBe(20);
    const s = start([of("Fire"), { ...of("Water"), id: "w" }], [bolt], { terrain: "volcanic_rift" });
    expect(castableSpells(s)).toEqual([{ spellId: "x", mpCost: 9 }, { spellId: "w", mpCost: 11 }]);
  });

  it("has all 15 terrains", () => {
    expect(TERRAIN_KEYS).toHaveLength(15);
  });

  it("applies the classification specials", () => {
    expect(dealt("thunder_wastes", of("Arcane"))).toBe(22);
    expect(dealt("storm_peaks", of("Arcane"))).toBe(22);
    expect(dealt("storm_peaks", of("Arcane", { category: "Physical" }))).toBe(20);
    const ward = spell("ward", { category: "Defense", damageMin: 40, damageMax: 40 });
    expect(cast(cast(start([ward], [bolt], { terrain: "stone_barrow" }), "ward"), "bolt").a.hp).toBe(89); // 62.5% off
    const mend = spell("mend", { category: "Regen", damageMin: 20, damageMax: 20, element: "Arcane" });
    const hurtFirst = (terrain: TerrainKey) => cast(cast(start([mend], [spell("big", { damageMin: 40, damageMax: 40 })], { terrain, first: "b" }), "big"), "mend");
    expect(hurtFirst("neutral_grounds").a.hp).toBe(75);
    expect(hurtFirst("sanctum_of_dawn").a.hp).toBe(90);
    expect(mpCostOf(start([mend], [bolt], { terrain: "verdant_overgrowth" }), mend)).toBe(8);
    const charged = spell("x", { castType: "Charged", damageMin: 20, damageMax: 40, element: "Fire" });
    expect(500 - pass(cast(start([charged], [bolt], { terrain: "arcane_spire", b: { hp: 500 } }), "x")).b.hp).toBe(70); // ceiling 44, then 1.6
  });

  it("compounds sustained Frost on the Glacial Expanse", () => {
    const frost = spell("frost", { element: "Frost", castType: "Continuous", damageMin: 20, damageMax: 20, scalingFactor: 0, mpModifier: 0 });
    let s = start([frost], [bolt], { terrain: "glacial_expanse", b: { hp: 500 } });
    s = cast(s, "frost");
    expect(s.b.hp).toBe(477);
    s = pass(s);
    expect(s.b.hp).toBe(449); // 20 * 1.2 * 1.15, rounded
  });

  it("jitters stats in the Chaos Crucible and rotates an element on the rotating terrains", () => {
    const hits = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const s = createBattle({ seed, terrain: "chaos_crucible", first: "a", a: mage([of("Arcane")]), b: mage([bolt]) });
      const hit = 100 - cast(s, "x").b.hp;
      expect(hit).toBeGreaterThanOrEqual(15); // 20 * 0.9 * 0.85 (Arcane is opposed there)
      expect(hit).toBeLessThanOrEqual(19);
      hits.add(hit);
    }
    expect(hits.size).toBeGreaterThan(1);
    for (const terrain of ["astral_plain", "ruined_colosseum"] as const) {
      let s = start([bolt], [bolt], { terrain, a: { hp: 900 }, b: { hp: 900 } });
      expect(ELEMENTS).toContain(s.terrain.roundElement);
      for (let i = 0; i < 6; i++) s = pass(s);
      expect(events(s, "terrain_round")).toHaveLength(4); // turns 1, 3, 5, 7
    }
    const s = start([bolt], [bolt], { terrain: "astral_plain" });
    const boosted = edit(s, (d) => void (d.terrain.roundElement = "Arcane"));
    expect(cast(boosted, "bolt").b.hp).toBe(65); // 30 * 1.15, rounded
  });

  it("an Environmental spell reshapes the terrain for 2 turns, for either side", () => {
    const quake = spell("quake", { category: "Environmental", element: "Frost" });
    const ice = spell("ice", { element: "Frost", damageMin: 20, damageMax: 20 });
    let s = start([quake, ice], [ice], { a: { hp: 500 }, b: { hp: 500 } });
    s = cast(s, "quake");
    expect(s.terrain.shift?.element).toBe("Frost");
    s = cast(s, "ice");
    expect(s.a.hp).toBe(477);
    s = cast(s, "ice");
    expect(s.b.hp).toBe(477);
    s = cast(s, "ice");
    expect(s.terrain.shift).toBeNull();
    expect(s.a.hp).toBe(457);
  });

  it("a sustained Environmental spell holds the shift until it ends", () => {
    const field = spell("field", { category: "Environmental", castType: "Continuous", element: "Frost", maintenanceCostPerTurn: 4 });
    let s = start([field], [bolt]);
    s = cast(s, "field");
    for (let i = 0; i < 5; i++) s = pass(s);
    expect(s.active).toBe("a");
    expect(s.terrain.shift?.element).toBe("Frost");
    s = pass(s, { release: true });
    expect(s.terrain.shift).toBeNull();
  });
});

describe("the client view never carries Will", () => {
  it("has no Will field, number or word for either side", () => {
    const heavy = spell("heavy", { willCostMin: 30, willCostMax: 30 });
    let s = start([heavy], [bolt], { b: { hp: 500 } });
    for (let i = 0; i < 4; i++) s = pass(cast(s, "heavy"));
    for (const side of ["a", "b"] as const) expect(JSON.stringify(toBattleView(s, side))).not.toMatch(/will/i);
    // The band key reaches only the side it belongs to.
    expect(toBattleView(s, "a").events.filter((e) => e.type === "feedback").length).toBeGreaterThan(0);
    expect(toBattleView(s, "b").events.filter((e) => e.type === "feedback")).toHaveLength(0);
  });
});

describe("every category and cast type, on every terrain", () => {
  // A small seeded generator for the test's own choices, separate from the battle's.
  const lcg = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  function fullDeck(offset: number): BattleSpell[] {
    const deck: BattleSpell[] = [];
    let i = offset;
    for (const category of CATEGORIES) {
      for (const castType of CAST_TYPES) {
        if (category === "Summon" && castType !== "Continuous") continue;
        const sustained = castType === "Continuous" || castType === "Channeled";
        deck.push(
          spell(`${category}-${castType}`, {
            category,
            castType,
            element: ELEMENTS[i++ % ELEMENTS.length],
            secondaryCategory: category === "Hybrid" ? (["Debuff", "Regen", "Environmental", "Buff", "Defense"] as const)[i % 5] : null,
            damageMin: 12,
            damageMax: 34,
            willCostMin: 10,
            willCostMax: 18,
            interruptionThreshold: castType === "Instant" || castType === "Trap" ? null : 18,
            maintenanceCostPerTurn: sustained ? 4 : null,
            drainRatio: category === "Drain" ? 0.3 : null,
            trap: castType === "Trap" ? { visibility: i % 2 ? "hidden" : "visible", trigger: (["on_opponent_attack", "on_opponent_cast", "on_own_offensive_cast"] as const)[i % 3] } : null,
          })
        );
      }
    }
    return deck;
  }

  function play(seed: number, terrain: TerrainKey): { final: BattleState; actions: BattleAction[]; initial: BattleState } {
    const pick = lcg(seed);
    const initial = createBattle({ seed, terrain, a: mage(fullDeck(seed), { hp: 160 }), b: mage(fullDeck(seed + 5), { hp: 160 }) });
    let s = initial;
    const actions: BattleAction[] = [];
    while (s.status === "active") {
      const options = castableSpells(s);
      const roll = pick();
      const action: BattleAction =
        roll < 0.05 || !options.length
          ? roll < 0.02 ? { type: "timeout" } : { type: "pass", release: pick() < 0.2 }
          : { type: "cast", spellId: options[Math.floor(pick() * options.length)].spellId, accuracy: pick(), target: pick() < 0.2 ? "summon" : "mage" };
      actions.push(action);
      s = resolveTurn(s, action);
      for (const c of [s.a, s.b]) {
        expect(c.hp).toBeLessThanOrEqual(c.maxHp);
        expect(c.mp).toBeGreaterThanOrEqual(0);
        expect(c.mp).toBeLessThanOrEqual(c.maxMp);
        expect(c.will).toBeGreaterThanOrEqual(0);
        expect(c.will).toBeLessThanOrEqual(c.willCapacity);
        expect(Number.isInteger(c.hp) && Number.isInteger(c.mp)).toBe(true);
      }
      expect(s.turn).toBeLessThanOrEqual(CFG.maxTurns);
    }
    return { final: s, actions, initial };
  }

  it("resolves random legal play to a finish with every invariant held, and replays it exactly", () => {
    const seen = new Set<string>();
    let seed = 1;
    for (const terrain of TERRAIN_KEYS) {
      for (let n = 0; n < 6; n++, seed++) {
        const { final, actions, initial } = play(seed, terrain);
        expect(final.winner).not.toBeNull();
        for (const e of final.log) seen.add(e.type);
        for (const side of ["a", "b"] as const) expect(JSON.stringify(toBattleView(final, side))).not.toMatch(/will/i);
        const replayed = actions.reduce((s, a) => resolveTurn(s, a), initial);
        expect(replayed).toEqual(final);
      }
    }
    // The run exercised the whole engine, not one corner of it.
    for (const type of ["hit", "heal", "effect", "trap_set", "trap_triggered", "charge_released", "interrupted", "sustain_started", "sustain_ended", "summon_appeared", "summon_gone", "terrain_shift", "feedback", "cast_failed", "knockoff"]) {
      expect(seen, type).toContain(type);
    }
  });
});
