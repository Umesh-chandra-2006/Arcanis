// Battle engine types (Build Plan 8, task B1). Everything here is server-side
// state: it holds Will numbers and must never be sent to a client. Clients get
// `toBattleView` (view.ts) only.
import type { CastType, Category, Element, Tier } from "../../shared/taxonomy";
import type { TerrainKey } from "./config";

export type Side = "a" | "b";
export type WillBand = "sharp" | "steady" | "strained" | "failing" | "broken";
export type SummonDirective = "attack" | "defend" | "support";

export interface SummonSkill {
  key: string;
  name: string;
  directive: SummonDirective;
}

/** Master Doc 5.1 and 5.5. A Summon spell without a profile gets the tier default. */
export interface SummonProfile {
  name: string;
  hp: number;
  attackRating: number;
  element: Element;
  mode: "autonomous" | "controlled";
  skills: SummonSkill[];
}

/**
 * The engine needs a trigger it can evaluate. The freeform condition text from
 * creation (Master Doc 5.2) is display only; creation maps it to one of these.
 */
export type TrapTrigger = "on_opponent_attack" | "on_opponent_cast" | "on_own_offensive_cast";

export interface TrapProfile {
  visibility: "visible" | "hidden";
  trigger: TrapTrigger;
}

/** A spell row as the engine reads it. Data-driven: no per-spell code. */
export interface BattleSpell {
  id: string;
  name: string;
  element: Element;
  category: Category;
  secondaryCategory: Category | null;
  /** First component of a Hybrid; the stored rows are all Attack plus the secondary. */
  hybridPrimary?: Category;
  castType: CastType;
  tier: Tier;
  damageMin: number;
  damageMax: number;
  mpCost: number;
  willCostMin: number;
  willCostMax: number;
  castTimeMs: number;
  scalingFactor: number | null;
  mpModifier: number | null;
  interruptionThreshold: number | null;
  maintenanceCostPerTurn: number | null;
  drainRatio: number | null;
  /** Proficiency tier 1 to 5 (Master Doc 2.1); 1 until proficiency ships. */
  proficiencyTier?: number;
  /** What a Regen or Drain restores. Default hp. */
  restores?: "hp" | "mp";
  /** What a Debuff reduces. Default damage. */
  debuffKind?: "damage" | "accuracy" | "will";
  summon?: SummonProfile | null;
  trap?: TrapProfile | null;
}

export type EffectKind = "shield" | "weaken" | "blind" | "empower";

export interface Effect {
  kind: EffectKind;
  /** Fraction, 0 to 1. */
  amount: number;
  /** Removed at the first turn start after this turn number. */
  expiresAfterTurn: number;
  /** When set, the effect is used up after this many applications. */
  charges?: number;
  /** Spell id; a second effect of the same kind from the same spell replaces the first. */
  source: string;
}

export interface Charging {
  spellId: string;
  /** Effect power fixed by the minigame at cast time, before the charge multiplier. */
  power: number;
  kind: "charged" | "channeled";
}

export interface Sustained {
  spellId: string;
  power: number;
  turns: number;
}

export interface SetTrap {
  spellId: string;
  power: number;
}

export interface ActiveSummon {
  spellId: string;
  profile: SummonProfile;
  hp: number;
  /** Autonomous only: fixed at summon time. */
  directive: SummonDirective | null;
  guarding: boolean;
  unstable: boolean;
}

export interface Combatant {
  name: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  /** Hidden (Master Doc 2.1). Never leaves the server. */
  will: number;
  willCapacity: number;
  deck: BattleSpell[];
  charging: Charging | null;
  sustained: Sustained | null;
  trap: SetTrap | null;
  summon: ActiveSummon | null;
  effects: Effect[];
}

export interface CombatantInit {
  name: string;
  hp: number;
  mp: number;
  willCapacity: number;
  deck: BattleSpell[];
}

export type BattleEventType =
  | "cast"
  | "cast_failed"
  | "knockoff"
  | "pass"
  | "timeout"
  | "hit"
  | "heal"
  | "restore_mp"
  | "effect"
  | "backlash"
  | "trap_set"
  | "trap_triggered"
  | "trap_dispelled"
  | "charge_started"
  | "charge_released"
  | "interrupted"
  | "sustain_started"
  | "sustain_ended"
  | "summon_appeared"
  | "summon_acted"
  | "summon_idle"
  | "summon_unstable"
  | "summon_gone"
  | "terrain_shift"
  | "terrain_round"
  | "feedback"
  | "forfeit"
  | "battle_end";

/**
 * One line of the turn log. No event ever carries a Will number; `feedback`
 * carries only the band key, and only to the side it belongs to.
 */
export interface BattleEvent {
  turn: number;
  type: BattleEventType;
  side: Side;
  visibleTo: "all" | Side;
  spellId?: string;
  name?: string;
  amount?: number;
  target?: "mage" | "summon";
  kind?: string;
  reason?: string;
  element?: Element;
  band?: WillBand;
  winner?: Side | "draw";
}

export interface TerrainState {
  key: TerrainKey;
  /** Micro-terrain shift from an Environmental spell (Master Doc 10). */
  shift: { element: Element; expiresAfterTurn: number; side: Side; sustained: boolean } | null;
  /** Ruined Colosseum and The Astral Plain: the element boosted this round. */
  roundElement: Element | null;
}

export interface BattleState {
  seed: number;
  /** PRNG state; every random draw advances it, so a battle replays from its seed. */
  rng: number;
  /** Counts single turns: one side acts per turn. */
  turn: number;
  active: Side;
  terrain: TerrainState;
  a: Combatant;
  b: Combatant;
  log: BattleEvent[];
  status: "active" | "finished";
  winner: Side | "draw" | null;
}

export type BattleAction =
  | {
      type: "cast";
      spellId: string;
      /** Server-scored minigame accuracy, 0 to 1 (Build Plan 8.4). Never a client number. */
      accuracy: number;
      target?: "mage" | "summon";
      /** Autonomous summon: the directive, when this cast is the Summon spell. */
      directive?: SummonDirective;
      /** Controlled summon: the skill it uses this turn; idle when absent. */
      summonSkill?: string;
      /** End the caster's own sustained spell before acting. */
      release?: boolean;
    }
  | { type: "pass"; summonSkill?: string; release?: boolean }
  /** Turn timer expired (Master Doc 11.8). */
  | { type: "timeout" };
