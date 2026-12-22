// Battle tuning (task B1). Numbers the Master Doc states are marked "doc"; the
// rest are starting values chosen so the engine can run, to be tuned through the
// balance harness (B8). Change numbers here, never in engine.ts.
import type { Element, Tier } from "../../shared/taxonomy";

type CapTier = Exclude<Tier, "Freestyle">;

export const BATTLE_CONFIG = {
  /** doc (Master Doc 2.1): lower edge of each band, as current Will over capacity. Under `failing` is Broken. */
  willBands: { sharp: 0.6, steady: 0.3, strained: 0.16, failing: 0.06 },
  /** Master Doc 2.1 "knockoff cast": reduced damage ceiling, slightly higher MP cost. */
  knockoff: { damageCeiling: 0.6, mpCost: 1.15 },
  willCost: {
    /**
     * Applied to every cast's Will cost in battle. Harness finding (2026-10-11):
     * at 1, the Master Doc's costs against the Master Doc's avatar Will leave a
     * default avatar Broken for about 40% of its turns, and one battle in five
     * runs to the turn limit. Founder to confirm or change the doc numbers.
     */
    battleScale: 0.6,
    /** Master Doc 5.1: Physical costs less Will, Hybrid 20% more (doc). */
    physical: 0.8,
    hybrid: 1.2,
    /** doc (Master Doc 2.1): reduction by proficiency tier 1 to 5. */
    proficiency: [1, 0.9, 0.8, 0.65, 0.5],
  },
  /** Charged releases amplified; Channeled has the higher sustained ceiling (Master Doc 5.2). */
  charge: { charged: 1.6, channeled: 1.25 },
  sustain: {
    /** Used when the spell row has no scaling_factor or mp_modifier, as a share of its average damage. */
    scalingShare: 0.15,
    mpModifierShare: 0.2,
    /** Variable damage "Will penalty if below threshold": share of base, in Strained or worse. */
    willPenaltyShare: 0.2,
    willPerTurn: { Basic: 2, Advanced: 4, Mega: 8 } as Record<CapTier, number>,
    mpPerTurn: { Basic: 4, Advanced: 8, Mega: 15 } as Record<CapTier, number>,
  },
  interruption: {
    /**
     * Applied to every spell's interruption threshold in battle. Harness finding
     * (2026-12-22): at 1, any Basic attack (25 to 40) breaks any Basic slow spell
     * (threshold about 19), so Charged and Channeled spells hardly ever landed.
     * Founder to confirm or change the doc's threshold ranges.
     */
    thresholdScale: 1.8,
    /** doc (Master Doc 5.2): Will penalty 5 to 15 by tier. */
    willPenalty: { Basic: 5, Advanced: 10, Mega: 15 } as Record<CapTier, number>,
    /** Channeled "small backlash HP loss", as a share of max HP. */
    channelBacklashHpShare: 0.05,
  },
  effects: {
    /** Effect strength at the bottom and top of the tier's damage range. Set by the harness's "worth bringing" table (second pass, 2026-12-22). */
    defense: [0.45, 0.75] as readonly [number, number],
    debuff: [0.25, 0.55] as readonly [number, number],
    buff: [0.5, 0.9] as readonly [number, number],
    /** Turns of the affected side that the effect covers. */
    shieldTurns: 2,
    debuffTurns: 3,
    buffTurns: 3,
    /** Stacked effects of one kind never exceed this. */
    stackCap: 0.8,
    regenHp: 1.3,
    regenMp: 1.3,
    /** Regen restores Will too. Never disclosed, never logged (Master Doc 2.1). */
    regenWill: 0.8,
    willDebuff: 0.5,
    drainRatioDefault: 0.3,
    /** Applied to every Drain's return: a full attack that also heals was the strongest pick in the harness. */
    drainScale: 0.6,
    /** Each half of a Hybrid works at this share of the spell's power. */
    hybridShare: 0.48,
  },
  trap: {
    /** A trap waits for its trigger and works once, so what it does is stronger than the same spell cast at will. */
    power: 1.2,
    /** Turns of the foe a Defense trap's shield still covers after the blow that sprang it. */
    shieldTurns: 1,
    /** Hidden traps cost more Will and MP, never less effect (Master Doc 5.2). */
    hiddenCost: 1.25,
    /** Any Debuff cast dispels the opponent's set trap. */
    debuffDispels: true,
  },
  summon: {
    /** Extra drain each time the summon uses a skill, on top of maintenance. */
    skillMp: 2,
    skillWill: 1,
    /** Caster in Failing or Broken: reduced damage, chance to turn on the caster. */
    unstableDamage: 0.5,
    backlashChance: 0.2,
    defendIntercept: 0.5,
    supportHeal: 0.5,
    /** Master Doc 5.5 midpoints, for a Summon spell row without a stored profile. */
    defaults: {
      Basic: { hp: 40, attackRating: 10 },
      Advanced: { hp: 105, attackRating: 25 },
      Mega: { hp: 275, attackRating: 55 },
    } as Record<CapTier, { hp: number; attackRating: number }>,
  },
  terrain: {
    /** doc (Master Doc 10): amplify is damage +15%, MP -10%. Oppose mirrors it. */
    amplify: { damage: 1.15, mp: 0.9 },
    oppose: { damage: 0.85, mp: 1.1 },
    /** doc: a reshape lasts 2 turns. A Hybrid's Environmental half is a minor shift. */
    shiftTurns: 2,
    minorShiftTurns: 1,
    colosseumBonus: 1.05,
    /** Thunder Wastes: Instant spells. Storm Peaks: Instant Attack spells ("projectiles"). */
    instantBonus: 1.1,
    projectileBonus: 1.1,
    /** Stone Barrow: Defense durability. */
    defenseBonus: 1.25,
    /** doc: Sanctum of Dawn doubles Regen. Verdant Overgrowth: Regen costs less MP. */
    regenMultiplier: 2,
    regenMpCost: 0.75,
    /** Arcane Spire: Hybrid, Charged and Channeled spells get a higher ceiling. */
    complexityCeiling: 1.1,
    /** Glacial Expanse: sustained Frost spells compound per turn held. */
    frostCompound: 1.2,
    /** Chaos Crucible: damage range and MP cost move by up to this share each cast. */
    chaosJitter: 0.1,
    /** Abyssal Depths: Lightning spells may backfire on the caster. */
    backfireChance: 0.15,
    backfireShare: 0.25,
    /** Volcanic Rift: passive damage to a summon each turn. */
    lavaDamage: 5,
  },
  /** Master Doc 11.8: a timed-out turn casts a random Instant at minimum damage. */
  timeoutAccuracy: 0,
  /** At this turn, or as soon as neither side can cast again, the side with the larger share of HP left wins. */
  maxTurns: 40,
};

export type BattleConfig = typeof BATTLE_CONFIG;

export interface TerrainDef {
  name: string;
  element: Element | null;
  opposes: readonly Element[];
  /** A random element each round: "full" treats it as the terrain's element, "minor" gives a small bonus. */
  rotating?: "full" | "minor";
}

/** Master Doc 10.1. */
export const TERRAINS = {
  volcanic_rift: { name: "Volcanic Rift", element: "Fire", opposes: ["Frost", "Water"] },
  abyssal_depths: { name: "Abyssal Depths", element: "Water", opposes: ["Fire", "Lightning"] },
  storm_peaks: { name: "Storm Peaks", element: "Wind", opposes: ["Earth"] },
  stone_barrow: { name: "Stone Barrow", element: "Earth", opposes: ["Wind", "Lightning"] },
  thunder_wastes: { name: "Thunder Wastes", element: "Lightning", opposes: ["Earth", "Water"] },
  void_rift: { name: "Void Rift", element: "Void", opposes: ["Light", "Nature"] },
  arcane_spire: { name: "Arcane Spire", element: "Arcane", opposes: ["Chaos"] },
  sanctum_of_dawn: { name: "Sanctum of Dawn", element: "Light", opposes: ["Void", "Shadow"] },
  shadow_labyrinth: { name: "Shadow Labyrinth", element: "Shadow", opposes: ["Light", "Arcane"] },
  verdant_overgrowth: { name: "Verdant Overgrowth", element: "Nature", opposes: ["Shadow", "Chaos"] },
  glacial_expanse: { name: "Glacial Expanse", element: "Frost", opposes: ["Fire", "Lightning"] },
  chaos_crucible: { name: "Chaos Crucible", element: "Chaos", opposes: ["Arcane", "Light"] },
  neutral_grounds: { name: "The Neutral Grounds", element: null, opposes: [] },
  ruined_colosseum: { name: "Ruined Colosseum", element: null, opposes: [], rotating: "minor" },
  astral_plain: { name: "The Astral Plain", element: null, opposes: [], rotating: "full" },
} as const satisfies Record<string, TerrainDef>;

export type TerrainKey = keyof typeof TERRAINS;
export const TERRAIN_KEYS = Object.keys(TERRAINS) as TerrainKey[];

/** Master Doc 13. Will here is the avatar's base capacity. */
export const AVATARS = {
  ashen: { name: "The Ashen", hp: 100, mp: 100, will: 100 },
  emberveil: { name: "Emberveil", hp: 90, mp: 110, will: 100 },
  tidecaller: { name: "Tidecaller", hp: 95, mp: 120, will: 95 },
  galeborn: { name: "Galeborn", hp: 85, mp: 105, will: 115 },
  stonewarden: { name: "Stonewarden", hp: 120, mp: 90, will: 95 },
  voidwalker: { name: "Voidwalker", hp: 80, mp: 115, will: 120 },
  dawnbringer: { name: "Dawnbringer", hp: 90, mp: 110, will: 125 },
  chaosborn: { name: "Chaosborn", hp: 95, mp: 105, will: 110 },
} as const;

export type AvatarKey = keyof typeof AVATARS;
