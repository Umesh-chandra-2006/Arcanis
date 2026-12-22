// Rule-based piloting of the opponent side (Build Plan 8.5, task B5). No LLM.
// The pilot reads the same state the engine does and only ever returns an
// action the engine accepts, so it is bound by the same MP, Will, interruption
// and summon rules as the human. Its randomness comes from a seeded generator
// that the caller keeps with the battle, so a battle replays exactly.
import { TIER_CAPS } from "../../shared/taxonomy";
import { BATTLE_CONFIG, type BattleConfig } from "./config";
import { castableSpells, components, summonProfile, terrainMods, trapProfile, willBand } from "./engine";
import type { BattleAction, BattleSpell, BattleState, Side, SummonDirective } from "./types";

/** Each 0 to 1; 0.5 is neutral (Master Doc 11.2). */
export interface Playstyle {
  aggression: number;
  risk: number;
  discipline: number;
}

export const NEUTRAL_PLAYSTYLE: Playstyle = { aggression: 0.5, risk: 0.5, discipline: 0.5 };

/** How far the pilot's score for a spell may move at random: plausible, not robotic. */
const NOISE = 0.25;

const OFFENSE = ["Attack", "Physical", "Drain"] as const;
const DEFENSE = ["Defense", "Regen"] as const;

export interface CastRecord {
  category: BattleSpell["category"];
  castType: BattleSpell["castType"];
  /** MP spent on the cast over the MP the caster had. */
  mpShare: number;
}

/**
 * The vector from a player's own battle history. Aggression: Attack and
 * Charged picks against Defense and Regen. Risk: Continuous and Channeled
 * against Instant. Discipline: one minus the average share of the pool spent.
 * Short histories are pulled toward neutral.
 */
export function playstyleFromHistory(casts: readonly CastRecord[]): Playstyle {
  if (!casts.length) return NEUTRAL_PLAYSTYLE;
  const count = (f: (c: CastRecord) => boolean) => casts.filter(f).length;
  const ratio = (a: number, b: number) => (a + b === 0 ? 0.5 : a / (a + b));
  const raw = {
    aggression: ratio(
      count((c) => (OFFENSE as readonly string[]).includes(c.category) || c.castType === "Charged"),
      count((c) => (DEFENSE as readonly string[]).includes(c.category))
    ),
    risk: ratio(count((c) => c.castType === "Continuous" || c.castType === "Channeled"), count((c) => c.castType === "Instant")),
    discipline: 1 - Math.min(1, (casts.reduce((sum, c) => sum + c.mpShare, 0) / casts.length) * 2),
  };
  const w = casts.length / (casts.length + 20);
  const blend = (v: number) => Math.round((w * v + (1 - w) * 0.5) * 1000) / 1000;
  return { aggression: blend(raw.aggression), risk: blend(raw.risk), discipline: blend(raw.discipline) };
}

/** Average spell strength, 0 to 100, from where each spell sits in the Basic-to-Mega damage span. */
export function deckStrength(deck: readonly BattleSpell[]): number {
  if (!deck.length) return 0;
  const lo = TIER_CAPS.Basic.damage[0];
  const hi = TIER_CAPS.Mega.damage[1];
  const avg = deck.reduce((sum, s) => sum + (s.damageMin + s.damageMax) / 2, 0) / deck.length;
  return Math.round((100 * (avg - lo)) / (hi - lo));
}

/** Matchmaking band (Build Plan 8.5): by deck strength, not Circle. */
export const strengthBand = (deck: readonly BattleSpell[]) => Math.floor(deckStrength(deck) / 10);

function scoreSpell(s: BattleState, side: Side, spell: BattleSpell, mpCost: number, style: Playstyle, cfg: BattleConfig): number {
  const me = s[side];
  const foe = s[side === "a" ? "b" : "a"];
  const parts = components(spell, cfg).map(([c]) => c);
  const has = (list: readonly string[]) => parts.some((c) => list.includes(c));
  const avg = (spell.damageMin + spell.damageMax) / 2;
  const hpShare = me.hp / me.maxHp;
  let score = 1;

  // Never repeat something already in place.
  if (spell.castType === "Trap" && me.trap) return 0;
  if (spell.category === "Summon" && me.summon) return 0;
  if ((spell.castType === "Continuous" || spell.castType === "Channeled") && me.sustained?.spellId === spell.id) return 0;
  if (me.charging) score *= spell.castType === "Charged" || spell.castType === "Channeled" ? 0 : 1;

  // Category against aggression.
  if (has(OFFENSE)) score *= 0.5 + style.aggression;
  if (has(DEFENSE)) score *= 1.5 - style.aggression;
  if (spell.castType === "Charged") score *= 0.6 + 0.8 * style.aggression;

  // Cast type against risk tolerance.
  if (spell.castType === "Continuous" || spell.castType === "Channeled") score *= 0.4 + 1.2 * style.risk;
  if (spell.castType === "Instant") score *= 1.3 - 0.6 * style.risk;

  // Cost against discipline, and the terrain.
  score *= 1 - style.discipline * Math.min(0.9, mpCost / Math.max(1, me.mp));
  score *= terrainMods(s, spell, cfg).damage;

  // The pilot's own state.
  // Healing waits until there is something to heal. A shield is worth most before the blows land, and only once.
  if (parts.includes("Regen")) score *= hpShare < 0.35 ? 2.2 : hpShare > 0.85 ? 0.15 : 1;
  if (parts.includes("Defense")) score *= me.effects.some((e) => e.kind === "shield") ? 0.1 : hpShare < 0.5 ? 2 : 1.4;
  const band = willBand(me, cfg);
  if (parts.includes("Regen") && band !== "sharp" && band !== "steady") score *= 2.5;
  const after = (me.will - spell.willCostMax * cfg.willCost.battleScale) / Math.max(1, me.willCapacity);
  if (after < cfg.willBands.failing) score *= 0.1;
  else if (after < cfg.willBands.strained) score *= 0.5;
  if (has(OFFENSE) && spell.castType === "Instant" && avg >= foe.hp) score *= 6;
  if (parts.includes("Buff") && me.effects.some((e) => e.kind === "empower")) score *= 0.2;
  if (parts.includes("Debuff") && foe.effects.some((e) => e.kind === "weaken" || e.kind === "blind")) score *= 0.2;
  if (parts.includes("Environmental") && s.terrain.shift?.element === spell.element) score *= 0.1;
  if (parts.includes("Environmental") && !me.deck.some((d) => d.id !== spell.id && d.element === spell.element)) score *= 0.4;

  // Counter-play.
  if (spell.interruptionThreshold !== null) {
    const threat = foe.deck.some((d) => d.castType === "Instant" && d.mpCost <= foe.mp && d.damageMax > spell.interruptionThreshold! * cfg.interruption.thresholdScale);
    if (threat) score *= 0.5;
  }
  const foeTrap = foe.trap ? foe.deck.find((d) => d.id === foe.trap!.spellId) : null;
  // Only a trap the pilot could see counts: a hidden one is hidden from it too.
  const seesTrap = !!foeTrap && trapProfile(foeTrap).visibility === "visible" && s.terrain.key !== "shadow_labyrinth";
  if (parts.includes("Debuff") && seesTrap) score *= 2;
  if (foe.charging && has(OFFENSE) && spell.castType === "Instant") {
    const threshold = foe.deck.find((d) => d.id === foe.charging!.spellId)?.interruptionThreshold;
    if (threshold != null && spell.damageMax > threshold * cfg.interruption.thresholdScale) score *= 1.8;
  }
  return Math.max(0, score);
}

/**
 * The piloted side's action for the current turn. `accuracyFor` supplies the
 * minigame result (B4 sampling); `rand` is the pilot's seeded generator.
 */
export function chooseAction(
  s: BattleState,
  style: Playstyle,
  accuracyFor: (spell: BattleSpell) => number,
  rand: () => number,
  cfg: BattleConfig = BATTLE_CONFIG
): BattleAction {
  const side = s.active;
  const me = s[side];
  const foe = s[side === "a" ? "b" : "a"];

  let summonSkill: string | undefined;
  if (me.summon?.profile.mode === "controlled") {
    const skills = me.summon.profile.skills;
    const wanted: SummonDirective = me.hp / me.maxHp < 0.4 ? "defend" : "attack";
    summonSkill = (skills.find((x) => x.directive === wanted) ?? skills[0])?.key;
  }

  let best: { spell: BattleSpell; score: number } | null = null;
  for (const option of castableSpells(s, cfg)) {
    const spell = me.deck.find((d) => d.id === option.spellId)!;
    const score = scoreSpell(s, side, spell, option.mpCost, style, cfg) * (1 - NOISE + 2 * NOISE * rand());
    if (score > 0 && (!best || score > best.score)) best = { spell, score };
  }
  if (!best) return { type: "pass", summonSkill };

  const spell = best.spell;
  let directive: SummonDirective | undefined;
  if (spell.category === "Summon") {
    const profile = summonProfile(spell, cfg);
    if (profile.mode === "autonomous") {
      const offered = profile.skills.map((x) => x.directive);
      const order: SummonDirective[] = style.aggression >= 0.4 ? ["attack", "defend", "support"] : ["defend", "support", "attack"];
      directive = order.find((d) => offered.includes(d));
    }
  }
  const offensive = components(spell, cfg).some(([c]) => (OFFENSE as readonly string[]).includes(c));
  const target = offensive && foe.summon && rand() < (foe.summon.guarding ? 0.6 : 0.25) ? "summon" : "mage";
  return { type: "cast", spellId: spell.id, accuracy: accuracyFor(spell), target, directive, summonSkill };
}
