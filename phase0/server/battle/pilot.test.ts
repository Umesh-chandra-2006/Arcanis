// Build Plan 16, async piloting: determinism under a fixed seed, and no
// impossible casts (the pilot respects MP and Will like the human does).
import { describe, it, expect } from "vitest";
import { CAST_TYPES, CATEGORIES, ELEMENTS } from "../../shared/taxonomy";
import { TERRAIN_KEYS, type TerrainKey } from "./config";
import { createBattle, nextRandom, resolveTurn } from "./engine";
import { NEUTRAL_PLAYSTYLE, chooseAction, deckStrength, playstyleFromHistory, strengthBand, type Playstyle } from "./pilot";
import type { BattleSpell, BattleState, CombatantInit } from "./types";

function spell(id: string, over: Partial<BattleSpell> = {}): BattleSpell {
  return {
    id, name: id, element: "Arcane", category: "Attack", secondaryCategory: null, castType: "Instant", tier: "Basic",
    damageMin: 14, damageMax: 30, mpCost: 10, willCostMin: 10, willCostMax: 16, castTimeMs: 500,
    scalingFactor: null, mpModifier: null, interruptionThreshold: null, maintenanceCostPerTurn: null, drainRatio: null,
    ...over,
  };
}

function fullDeck(): BattleSpell[] {
  const deck: BattleSpell[] = [];
  let i = 0;
  for (const category of CATEGORIES) {
    for (const castType of CAST_TYPES) {
      if (category === "Summon" && castType !== "Continuous") continue;
      const held = castType !== "Instant" && castType !== "Trap";
      deck.push(
        spell(`${category}-${castType}`, {
          category,
          castType,
          element: ELEMENTS[i++ % ELEMENTS.length],
          secondaryCategory: category === "Hybrid" ? "Debuff" : null,
          interruptionThreshold: held ? 18 : null,
          maintenanceCostPerTurn: castType === "Continuous" || castType === "Channeled" ? 4 : null,
        })
      );
    }
  }
  return deck;
}

const mage = (deck: BattleSpell[], over: Partial<CombatantInit> = {}): CombatantInit => ({ name: "Mage", hp: 140, mp: 100, willCapacity: 100, deck, ...over });

function autoBattle(seed: number, terrain: TerrainKey, styles: [Playstyle, Playstyle], decks: [BattleSpell[], BattleSpell[]] = [fullDeck(), fullDeck()]) {
  let s = createBattle({ seed, terrain, a: mage(decks[0]), b: mage(decks[1]) });
  const pilot = { rng: (seed ^ 0x9e3779b9) >>> 0 };
  const rand = () => nextRandom(pilot);
  const picks: string[] = [];
  while (s.status === "active") {
    const action = chooseAction(s, styles[s.active === "a" ? 0 : 1], () => 0.3 + 0.6 * rand(), rand);
    picks.push(action.type === "cast" ? action.spellId : action.type);
    s = resolveTurn(s, action); // throws on an impossible cast
  }
  return { final: s, picks };
}

describe("the pilot", () => {
  it("only ever makes legal moves, on every terrain, and the battle ends", () => {
    let seed = 100;
    for (const terrain of TERRAIN_KEYS) {
      for (const style of [NEUTRAL_PLAYSTYLE, { aggression: 1, risk: 1, discipline: 0 }, { aggression: 0, risk: 0, discipline: 1 }]) {
        const { final } = autoBattle(seed++, terrain, [style, NEUTRAL_PLAYSTYLE]);
        expect(final.winner).not.toBeNull();
      }
    }
  });

  it("is deterministic under a fixed seed", () => {
    const one = autoBattle(5, "neutral_grounds", [NEUTRAL_PLAYSTYLE, NEUTRAL_PLAYSTYLE]);
    const two = autoBattle(5, "neutral_grounds", [NEUTRAL_PLAYSTYLE, NEUTRAL_PLAYSTYLE]);
    expect(two.picks).toEqual(one.picks);
    expect(two.final).toEqual(one.final);
    expect(autoBattle(6, "neutral_grounds", [NEUTRAL_PLAYSTYLE, NEUTRAL_PLAYSTYLE]).picks).not.toEqual(one.picks);
  });

  it("passes when it can pay for nothing", () => {
    const s = createBattle({ seed: 1, terrain: "neutral_grounds", first: "a", a: mage([spell("x")], { mp: 3 }), b: mage([spell("y")]) });
    expect(chooseAction(s, NEUTRAL_PLAYSTYLE, () => 0.5, () => 0.5)).toEqual({ type: "pass", summonSkill: undefined });
  });

  const share = (style: Playstyle, match: (id: string) => boolean) => {
    let hits = 0;
    let total = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { picks } = autoBattle(seed, "neutral_grounds", [style, style]);
      const casts = picks.filter((id) => id !== "pass" && id !== "timeout");
      total += casts.length;
      hits += casts.filter(match).length;
    }
    return hits / total;
  };

  it("plays the way its vector says", () => {
    const offense = (id: string) => /^(Attack|Physical|Drain)-/.test(id);
    expect(share({ aggression: 0.95, risk: 0.5, discipline: 0.5 }, offense)).toBeGreaterThan(share({ aggression: 0.05, risk: 0.5, discipline: 0.5 }, offense) + 0.1);
    const held = (id: string) => /-(Continuous|Channeled)$/.test(id);
    expect(share({ aggression: 0.5, risk: 0.95, discipline: 0.5 }, held)).toBeGreaterThan(share({ aggression: 0.5, risk: 0.05, discipline: 0.5 }, held) + 0.1);
  });

  it("does not walk into a failed cast when a cheaper spell exists", () => {
    let s: BattleState = createBattle({
      seed: 3, terrain: "neutral_grounds", first: "a",
      a: mage([spell("heavy", { willCostMin: 40, willCostMax: 40, damageMax: 40 }), spell("light", { willCostMin: 4, willCostMax: 4 })]),
      b: mage([spell("y")]),
    });
    s = structuredClone(s);
    s.a.will = 26;
    const r = { rng: 9 };
    for (let i = 0; i < 20; i++) {
      const action = chooseAction(s, NEUTRAL_PLAYSTYLE, () => 0.5, () => nextRandom(r));
      expect(action).toMatchObject({ type: "cast", spellId: "light" });
    }
  });

  it("finishes a foe it can finish", () => {
    let s = createBattle({
      seed: 3, terrain: "neutral_grounds", first: "a",
      a: mage([spell("ward", { category: "Defense" }), spell("strike", { damageMin: 30, damageMax: 30 })]),
      b: mage([spell("y")], { hp: 20 }),
    });
    const r = { rng: 4 };
    for (let i = 0; i < 20; i++) expect(chooseAction(s, { aggression: 0.2, risk: 0.5, discipline: 0.5 }, () => 0.5, () => nextRandom(r))).toMatchObject({ spellId: "strike" });
    s = resolveTurn(s, { type: "cast", spellId: "strike", accuracy: 1 });
    expect(s.winner).toBe("a");
  });
});

describe("playstyle vector and deck strength", () => {
  it("is neutral with no history and moves with it", () => {
    expect(playstyleFromHistory([])).toEqual(NEUTRAL_PLAYSTYLE);
    const attacks = Array.from({ length: 60 }, () => ({ category: "Attack" as const, castType: "Instant" as const, mpShare: 0.4 }));
    const v = playstyleFromHistory(attacks);
    expect(v.aggression).toBeGreaterThan(0.8);
    expect(v.risk).toBeLessThan(0.2);
    expect(v.discipline).toBeLessThan(0.4);
    const careful = Array.from({ length: 60 }, () => ({ category: "Regen" as const, castType: "Continuous" as const, mpShare: 0.05 }));
    const c = playstyleFromHistory(careful);
    expect(c.aggression).toBeLessThan(0.2);
    expect(c.risk).toBeGreaterThan(0.8);
    expect(c.discipline).toBeGreaterThan(0.7);
    // A short history stays near neutral.
    expect(playstyleFromHistory(attacks.slice(0, 2)).aggression).toBeLessThan(0.6);
  });

  it("bands decks by average spell strength", () => {
    const basic = [spell("a", { damageMin: 10, damageMax: 20 })];
    const mega = [spell("b", { tier: "Mega", damageMin: 150, damageMax: 200 })];
    expect(deckStrength([])).toBe(0);
    expect(deckStrength(mega)).toBeGreaterThan(deckStrength(basic));
    expect(strengthBand(basic)).toBe(0);
    expect(strengthBand(mega)).toBe(8);
  });
});
