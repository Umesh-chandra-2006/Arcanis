// Battle engine (Build Plan 8.2, 8.3; task B1). Pure and data-driven: a turn is
// `resolveTurn(state, action)`, which returns a new state and never touches the
// database, the clock or Math.random. Every random draw comes from the seeded
// generator in the state, so a battle replays exactly from its seed and actions.
//
// One side acts per turn. A turn runs in the fixed order of Build Plan 8.2:
// selection, minigame result, terrain modifiers, interruption check, trap
// trigger check, stat updates, summon resolution, win check. One exception: a
// trap that answers an attack fires before the interruption check, because
// Master Doc 5.2 says a Defense trap can protect a charge.
//
// Upkeep for the side about to act (maintenance, sustained ticks, charge
// release) runs at the end of the previous turn, so a returned state is always
// "waiting for the active side's action" and `castableSpells` can read it as is.
import { ELEMENTS, TIER_CAPS, type Category, type Element, type Tier } from "../../shared/taxonomy";
import { BATTLE_CONFIG, TERRAINS, TERRAIN_KEYS, type BattleConfig, type TerrainDef, type TerrainKey } from "./config";
import type {
  BattleAction,
  BattleEvent,
  BattleEventType,
  BattleSpell,
  BattleState,
  Combatant,
  CombatantInit,
  Effect,
  EffectKind,
  Side,
  SummonDirective,
  SummonProfile,
  TrapProfile,
  WillBand,
} from "./types";

export class BattleError extends Error {
  constructor(public code: "battle_finished" | "unknown_spell" | "not_enough_mp" | "bad_directive") {
    super(code);
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const otherSide = (side: Side): Side => (side === "a" ? "b" : "a");
const capTier = (tier: Tier) => (tier === "Freestyle" ? "Basic" : tier);
const lerp = ([lo, hi]: readonly [number, number], t: number) => lo + (hi - lo) * t;

/** mulberry32. Advances the state held in the battle. */
export function nextRandom(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function willBand(c: Pick<Combatant, "will" | "willCapacity">, cfg: BattleConfig = BATTLE_CONFIG): WillBand {
  const share = c.willCapacity > 0 ? c.will / c.willCapacity : 0;
  const b = cfg.willBands;
  if (share >= b.sharp) return "sharp";
  if (share >= b.steady) return "steady";
  if (share >= b.strained) return "strained";
  if (share >= b.failing) return "failing";
  return "broken";
}

const collapsed = (band: WillBand) => band === "failing" || band === "broken";
const strained = (band: WillBand) => band === "strained" || collapsed(band);

export function components(spell: BattleSpell, cfg: BattleConfig = BATTLE_CONFIG): Array<[Category, number]> {
  if (spell.category !== "Hybrid") return [[spell.category, 1]];
  const share = cfg.effects.hybridShare;
  const first = spell.hybridPrimary ?? "Attack";
  return spell.secondaryCategory ? [[first, share], [spell.secondaryCategory, share]] : [[first, 1]];
}

const DAMAGING: readonly Category[] = ["Attack", "Physical", "Drain"];
const isOffensive = (spell: BattleSpell, cfg: BattleConfig) => components(spell, cfg).some(([c]) => DAMAGING.includes(c));

export function trapProfile(spell: BattleSpell): TrapProfile {
  if (spell.trap) return spell.trap;
  const trigger = spell.category === "Buff" ? "on_own_offensive_cast" : "on_opponent_attack";
  return { visibility: "visible", trigger };
}

export function summonProfile(spell: BattleSpell, cfg: BattleConfig = BATTLE_CONFIG): SummonProfile {
  if (spell.summon) return spell.summon;
  const d = cfg.summon.defaults[capTier(spell.tier)];
  return {
    name: spell.name,
    hp: d.hp,
    attackRating: d.attackRating,
    element: spell.element,
    mode: "autonomous",
    skills: [{ key: "strike", name: "Strike", directive: "attack" }],
  };
}

export function terrainMods(s: BattleState, spell: BattleSpell, cfg: BattleConfig = BATTLE_CONFIG): { damage: number; mp: number } {
  const t: TerrainDef = TERRAINS[s.terrain.key];
  const T = cfg.terrain;
  let damage = 1;
  let mp = 1;
  const amplified =
    s.terrain.shift?.element === spell.element ||
    t.element === spell.element ||
    (t.rotating === "full" && s.terrain.roundElement === spell.element);
  if (amplified) {
    damage *= T.amplify.damage;
    mp *= T.amplify.mp;
  } else if (t.opposes.includes(spell.element)) {
    damage *= T.oppose.damage;
    mp *= T.oppose.mp;
  }
  if (t.rotating === "minor" && s.terrain.roundElement === spell.element) damage *= T.colosseumBonus;
  if (s.terrain.key === "thunder_wastes" && spell.castType === "Instant") damage *= T.instantBonus;
  if (s.terrain.key === "storm_peaks" && spell.castType === "Instant" && spell.category === "Attack") damage *= T.projectileBonus;
  return { damage, mp };
}

/** MP the spell costs this side right now, before any knockoff surcharge. Safe to show the player. */
export function mpCostOf(s: BattleState, spell: BattleSpell, cfg: BattleConfig = BATTLE_CONFIG): number {
  let cost = spell.mpCost * terrainMods(s, spell, cfg).mp;
  if (s.terrain.key === "verdant_overgrowth" && components(spell, cfg).some(([c]) => c === "Regen")) cost *= cfg.terrain.regenMpCost;
  if (spell.castType === "Trap" && trapProfile(spell).visibility === "hidden") cost *= cfg.trap.hiddenCost;
  return Math.max(1, Math.round(cost));
}

/** Spells the active side can pay for. */
export function castableSpells(s: BattleState, cfg: BattleConfig = BATTLE_CONFIG): Array<{ spellId: string; mpCost: number }> {
  if (s.status !== "active") return [];
  const c = s[s.active];
  return c.deck.map((spell) => ({ spellId: spell.id, mpCost: mpCostOf(s, spell, cfg) })).filter((x) => x.mpCost <= c.mp);
}

function newCombatant(init: CombatantInit): Combatant {
  return {
    name: init.name,
    hp: init.hp,
    maxHp: init.hp,
    mp: init.mp,
    maxMp: init.mp,
    will: init.willCapacity,
    willCapacity: init.willCapacity,
    deck: init.deck,
    charging: null,
    sustained: null,
    trap: null,
    summon: null,
    effects: [],
  };
}

export function createBattle(
  init: { seed: number; terrain?: TerrainKey; first?: Side; a: CombatantInit; b: CombatantInit },
  cfg: BattleConfig = BATTLE_CONFIG
): BattleState {
  const s: BattleState = {
    seed: init.seed,
    rng: init.seed >>> 0,
    turn: 1,
    active: "a",
    terrain: { key: "neutral_grounds", shift: null, roundElement: null },
    a: newCombatant(init.a),
    b: newCombatant(init.b),
    log: [],
    status: "active",
    winner: null,
  };
  // Both draws always happen, so the same seed gives the same battle whatever is overridden.
  const terrainRoll = TERRAIN_KEYS[Math.floor(nextRandom(s) * TERRAIN_KEYS.length)];
  const firstRoll: Side = nextRandom(s) < 0.5 ? "a" : "b";
  s.terrain.key = init.terrain ?? terrainRoll;
  s.active = init.first ?? firstRoll;
  engine(s, cfg).startTurn(s.active);
  return s;
}

/** Nothing left to cast and nothing still working. Mana does not return by itself, so two spent mages would only pass until the turn limit. */
function spent(s: BattleState, c: Combatant, cfg: BattleConfig): boolean {
  return !c.charging && !c.sustained && !c.summon && c.deck.every((x) => mpCostOf(s, x, cfg) > c.mp);
}

export function resolveTurn(state: BattleState, action: BattleAction, cfg: BattleConfig = BATTLE_CONFIG): BattleState {
  if (state.status !== "active") throw new BattleError("battle_finished");
  const s = structuredClone(state);
  const e = engine(s, cfg);
  const side = s.active;
  e.act(side, action);
  if (!e.checkWin()) e.summonAct(side, action);
  if (e.checkWin()) return s;
  const byHealthLeft = (reason: string) => {
    const share = (c: Combatant) => c.hp / c.maxHp;
    e.finish(share(s.a) === share(s.b) ? "draw" : share(s.a) > share(s.b) ? "a" : "b", reason);
    return s;
  };
  if (s.turn >= cfg.maxTurns) return byHealthLeft("turn_limit");
  s.turn += 1;
  s.active = otherSide(side);
  e.startTurn(s.active);
  if (!e.checkWin() && spent(s, s.a, cfg) && spent(s, s.b, cfg)) return byHealthLeft("exhausted");
  return s;
}

/** A 60 second disconnect (Master Doc 11.8), or a player who leaves. */
export function forfeit(state: BattleState, side: Side, cfg: BattleConfig = BATTLE_CONFIG): BattleState {
  if (state.status !== "active") throw new BattleError("battle_finished");
  const s = structuredClone(state);
  s.log.push({ turn: s.turn, type: "forfeit", side, visibleTo: "all" });
  engine(s, cfg).finish(otherSide(side), "forfeit");
  return s;
}

function engine(s: BattleState, cfg: BattleConfig) {
  const rand = () => nextRandom(s);
  const spellOf = (side: Side, id: string) => s[side].deck.find((x) => x.id === id)!;

  function emit(type: BattleEventType, side: Side, data: Partial<BattleEvent> = {}, visibleTo: "all" | Side = "all") {
    s.log.push({ turn: s.turn, type, side, visibleTo, ...data });
  }

  function finish(winner: Side | "draw", reason: string) {
    s.status = "finished";
    s.winner = winner;
    emit("battle_end", winner === "draw" ? s.active : winner, { winner, reason });
  }

  function checkWin(): boolean {
    if (s.status === "finished") return true;
    const aDown = s.a.hp <= 0;
    const bDown = s.b.hp <= 0;
    if (!aDown && !bDown) return false;
    finish(aDown && bDown ? "draw" : aDown ? "b" : "a", "defeat");
    return true;
  }

  // ---- resources ----

  function endSustained(side: Side, reason: string) {
    const c = s[side];
    if (!c.sustained) return;
    const spellId = c.sustained.spellId;
    c.sustained = null;
    c.effects = c.effects.filter((x) => x.source !== spellId);
    if (s.terrain.shift?.sustained && s.terrain.shift.side === side) s.terrain.shift = null;
    emit("sustain_ended", side, { spellId, reason });
  }

  function dismissSummon(side: Side, reason: string) {
    const c = s[side];
    if (!c.summon) return;
    emit("summon_gone", side, { spellId: c.summon.spellId, name: c.summon.profile.name, reason });
    c.summon = null;
  }

  function spendMp(side: Side, amount: number) {
    const c = s[side];
    c.mp = Math.max(0, c.mp - Math.round(amount));
    // Master Doc 5.1: caster MP at zero dissipates the summon at once.
    if (c.mp === 0) dismissSummon(side, "mp");
  }

  /**
   * Every Will change goes through here. `announce` is true for a cast: the
   * caster gets a feedback event whenever the cast leaves them Strained or
   * worse. Otherwise feedback fires only when the band drops.
   */
  function changeWill(side: Side, delta: number, announce: boolean) {
    const c = s[side];
    const before = willBand(c, cfg);
    c.will = clamp(Math.round(c.will + delta), 0, c.willCapacity);
    const after = willBand(c, cfg);
    if (delta < 0 && strained(after) && (announce || after !== before)) emit("feedback", side, { band: after }, side);
    if (collapsed(after)) {
      // Master Doc 5.2: a sustained spell breaks when Will drops to Failing.
      if (c.sustained) endSustained(side, "focus");
      if (c.summon && !c.summon.unstable) {
        c.summon.unstable = true;
        emit("summon_unstable", side, { name: c.summon.profile.name });
      }
    } else if (c.summon?.unstable) {
      c.summon.unstable = false;
    }
  }

  function willCostOf(spell: BattleSpell): number {
    let cost = spell.willCostMin + rand() * (spell.willCostMax - spell.willCostMin);
    cost *= cfg.willCost.battleScale;
    if (spell.category === "Physical") cost *= cfg.willCost.physical;
    if (spell.category === "Hybrid") cost *= cfg.willCost.hybrid;
    cost *= cfg.willCost.proficiency[clamp((spell.proficiencyTier ?? 1) - 1, 0, 4)];
    if (spell.castType === "Trap" && trapProfile(spell).visibility === "hidden") cost *= cfg.trap.hiddenCost;
    return cost;
  }

  // ---- effects ----

  function sumEffect(side: Side, kind: EffectKind): number {
    const total = s[side].effects.filter((x) => x.kind === kind).reduce((sum, x) => sum + x.amount, 0);
    return Math.min(cfg.effects.stackCap, total);
  }

  function useCharges(side: Side, kind: EffectKind) {
    const c = s[side];
    for (const x of c.effects) if (x.kind === kind && x.charges !== undefined) x.charges -= 1;
    c.effects = c.effects.filter((x) => x.charges === undefined || x.charges > 0);
  }

  function addEffect(side: Side, effect: Effect, by: Side) {
    const c = s[side];
    c.effects = c.effects.filter((x) => !(x.kind === effect.kind && x.source === effect.source));
    c.effects.push(effect);
    emit("effect", by, { kind: effect.kind, spellId: effect.source, target: "mage" });
  }

  /** Where `power` sits in the tier's damage range, 0 to 1. Sets the strength of non-damage effects. */
  function strength(spell: BattleSpell, power: number): number {
    const [lo, hi] = TIER_CAPS[spell.tier].damage;
    return clamp((power - lo) / (hi - lo), 0, 1);
  }

  function heal(side: Side, amount: number, spellId?: string) {
    const c = s[side];
    const healed = Math.min(c.maxHp - c.hp, Math.max(0, Math.round(amount)));
    c.hp += healed;
    if (healed > 0) emit("heal", side, { amount: healed, spellId });
  }

  function restoreMp(side: Side, amount: number, spellId?: string) {
    const c = s[side];
    const restored = Math.min(c.maxMp - c.mp, Math.max(0, Math.round(amount)));
    c.mp += restored;
    if (restored > 0) emit("restore_mp", side, { amount: restored, spellId });
  }

  /** Damage with no shield, trap or interruption step: backlash, backfire, a summon turning on its caster. */
  function hurt(side: Side, amount: number, reason: string) {
    const dealt = Math.max(0, Math.round(amount));
    if (!dealt) return;
    s[side].hp -= dealt;
    emit("backlash", side, { amount: dealt, reason });
  }

  // ---- traps ----

  function fireTrap(owner: Side) {
    const c = s[owner];
    if (!c.trap) return;
    const { spellId, power } = c.trap;
    const spell = spellOf(owner, spellId);
    c.trap = null;
    // A hidden trap is revealed in the log once it has fired (Build Plan 8.3).
    emit("trap_triggered", owner, { spellId, name: spell.name });
    applyEffect(owner, spell, power, { fromTrap: true });
  }

  // ---- hits ----

  function interrupt(side: Side, slot: "charging" | "sustained" | "summon") {
    const c = s[side];
    const spellId = c[slot]!.spellId;
    const spell = spellOf(side, spellId);
    if (slot === "charging") c.charging = null;
    else if (slot === "sustained") endSustained(side, "interrupted");
    else dismissSummon(side, "interrupted");
    emit("interrupted", side, { spellId, name: spell.name, kind: slot });
    if (spell.castType === "Channeled") hurt(side, c.maxHp * cfg.interruption.channelBacklashHpShare, "collapsed_channel");
    changeWill(side, -cfg.interruption.willPenalty[capTier(spell.tier)], false);
  }

  /**
   * One hit from `from` on the other side. Returns the damage that landed.
   * Order: attacker's weakening, the target's answering trap, shields, a
   * guarding summon, HP, then the interruption check on that single hit.
   */
  function hit(from: Side, amount: number, o: { spellId?: string; element?: Element; target?: "mage" | "summon"; viaSummon?: boolean }): number {
    const to = otherSide(from);
    const t = s[to];
    let dmg = amount;
    if (!o.viaSummon) dmg *= 1 - sumEffect(from, "weaken");

    if (o.target === "summon" && t.summon) {
      const dealt = Math.max(0, Math.round(dmg));
      t.summon.hp -= dealt;
      emit("hit", from, { amount: dealt, target: "summon", spellId: o.spellId, element: o.element });
      if (t.summon.hp <= 0) dismissSummon(to, "destroyed");
      return dealt;
    }

    if (t.trap && trapProfile(spellOf(to, t.trap.spellId)).trigger === "on_opponent_attack") fireTrap(to);
    dmg *= 1 - sumEffect(to, "shield");
    useCharges(to, "shield");

    if (t.summon?.guarding) {
      const taken = Math.round(dmg * cfg.summon.defendIntercept);
      dmg -= taken;
      t.summon.hp -= taken;
      emit("hit", from, { amount: taken, target: "summon", spellId: o.spellId, element: o.element });
      if (t.summon.hp <= 0) dismissSummon(to, "destroyed");
    }

    const dealt = Math.max(0, Math.round(dmg));
    t.hp -= dealt;
    emit("hit", from, { amount: dealt, target: "mage", spellId: o.spellId, element: o.element });

    for (const slot of ["charging", "sustained", "summon"] as const) {
      const held = t[slot];
      if (!held) continue;
      const threshold = spellOf(to, held.spellId).interruptionThreshold;
      if (threshold !== null && dealt > threshold * cfg.interruption.thresholdScale) interrupt(to, slot);
    }
    return dealt;
  }

  // ---- what a spell does ----

  function shiftTerrain(side: Side, spell: BattleSpell, turns: number, sustained: boolean) {
    s.terrain.shift = { element: spell.element, expiresAfterTurn: s.turn + turns, side, sustained };
    emit("terrain_shift", side, { element: spell.element, spellId: spell.id });
  }

  function applyEffect(
    side: Side,
    spell: BattleSpell,
    power: number,
    o: { fromTrap?: boolean; target?: "mage" | "summon"; sustained?: boolean; minimum?: boolean } = {}
  ) {
    const foe = otherSide(side);
    const E = cfg.effects;
    const mods = terrainMods(s, spell, cfg);

    const ambush = o.fromTrap ? cfg.trap.power : 1;

    for (const [category, share] of components(spell, cfg)) {
      const p = power * share * ambush;
      const t = strength(spell, power) * share;
      switch (category) {
        case "Attack":
        case "Physical":
        case "Drain": {
          const own = s[side].trap;
          if (!o.fromTrap && own && trapProfile(spellOf(side, own.spellId)).trigger === "on_own_offensive_cast") fireTrap(side);
          const dmg = p * mods.damage * (1 + sumEffect(side, "empower"));
          useCharges(side, "empower");
          const dealt = hit(side, dmg, { spellId: spell.id, element: spell.element, target: o.target });
          if (s.terrain.key === "abyssal_depths" && spell.element === "Lightning" && rand() < cfg.terrain.backfireChance) {
            hurt(side, dealt * cfg.terrain.backfireShare, "backfire");
          }
          if (category === "Drain") {
            const back = dealt * (spell.drainRatio ?? E.drainRatioDefault) * E.drainScale;
            if (spell.restores === "mp") restoreMp(side, back, spell.id);
            else heal(side, back, spell.id);
          }
          break;
        }
        case "Defense": {
          const bonus = s.terrain.key === "stone_barrow" ? cfg.terrain.defenseBonus : 1;
          addEffect(
            side,
            {
              kind: "shield",
              amount: lerp(E.defense, t) * bonus * ambush,
              // A trap's shield covers the blow that sprang it and the foe's next turns; a cast or sustained one only their next turns.
              expiresAfterTurn: o.fromTrap ? s.turn + 2 * cfg.trap.shieldTurns : s.turn + 2 * E.shieldTurns - 1,
              source: spell.id,
            },
            side
          );
          break;
        }
        case "Regen": {
          const boost = s.terrain.key === "sanctum_of_dawn" ? cfg.terrain.regenMultiplier : 1;
          if (spell.restores === "mp") restoreMp(side, p * E.regenMp * boost, spell.id);
          else heal(side, p * E.regenHp * boost, spell.id);
          // Hidden: no event, and never above capacity.
          changeWill(side, p * E.regenWill * boost, false);
          break;
        }
        case "Debuff": {
          const kind = spell.debuffKind ?? "damage";
          if (kind === "will") changeWill(foe, -p * E.willDebuff, false);
          else {
            addEffect(
              foe,
              {
                kind: kind === "accuracy" ? "blind" : "weaken",
                amount: lerp(E.debuff, t) * ambush,
                expiresAfterTurn: o.sustained ? s.turn + 1 : s.turn + 2 * E.debuffTurns - 1,
                source: spell.id,
              },
              side
            );
          }
          if (cfg.trap.debuffDispels && s[foe].trap) {
            s[foe].trap = null;
            emit("trap_dispelled", side, { spellId: spell.id });
          }
          break;
        }
        case "Buff":
          addEffect(
            side,
            {
              kind: "empower",
              amount: lerp(E.buff, t) * ambush,
              expiresAfterTurn: s.turn + 2 * E.buffTurns,
              // A Buff trap amplifies the one cast that set it off.
              charges: o.fromTrap ? 1 : undefined,
              source: spell.id,
            },
            side
          );
          break;
        case "Environmental": {
          const minor = spell.category === "Hybrid";
          shiftTerrain(side, spell, minor ? cfg.terrain.minorShiftTurns : cfg.terrain.shiftTurns, !!o.sustained);
          break;
        }
        case "Summon":
        case "Hybrid":
          break;
      }
    }
  }

  /** Variable damage for Continuous and Channeled (Master Doc 5.2). */
  function tickSustained(side: Side) {
    const c = s[side];
    const st = c.sustained;
    if (!st) return;
    const spell = spellOf(side, st.spellId);
    const avg = (spell.damageMin + spell.damageMax) / 2;
    const scaling = spell.scalingFactor ?? avg * cfg.sustain.scalingShare;
    const mpModifier = spell.mpModifier ?? avg * cfg.sustain.mpModifierShare;
    const penalty = strained(willBand(c, cfg)) ? st.power * cfg.sustain.willPenaltyShare : 0;
    let power = Math.max(0, st.power + st.turns * scaling + (c.mp / c.maxMp) * mpModifier - penalty);
    if (s.terrain.key === "glacial_expanse" && spell.element === "Frost") power *= cfg.terrain.frostCompound ** st.turns;
    applyEffect(side, spell, power, { sustained: true });
  }

  function startSustained(side: Side, spell: BattleSpell, power: number) {
    const c = s[side];
    if (c.sustained) endSustained(side, "replaced");
    c.sustained = { spellId: spell.id, power, turns: 0 };
    emit("sustain_started", side, { spellId: spell.id, name: spell.name });
    tickSustained(side);
    // A caster already in Failing cannot hold it: it fires once and drops.
    if (c.sustained && collapsed(willBand(c, cfg))) endSustained(side, "focus");
  }

  function summon(side: Side, spell: BattleSpell, directive?: SummonDirective) {
    const c = s[side];
    const profile = summonProfile(spell, cfg);
    let chosen: SummonDirective | null = null;
    if (profile.mode === "autonomous") {
      const offered = profile.skills.map((x) => x.directive);
      if (directive && !offered.includes(directive)) throw new BattleError("bad_directive");
      chosen = directive ?? offered[0] ?? null;
    }
    if (c.summon) dismissSummon(side, "replaced");
    c.summon = { spellId: spell.id, profile, hp: profile.hp, directive: chosen, guarding: false, unstable: collapsed(willBand(c, cfg)) };
    emit("summon_appeared", side, { spellId: spell.id, name: profile.name });
    if (c.summon.unstable) emit("summon_unstable", side, { name: profile.name });
  }

  // ---- the active side's action ----

  function cast(side: Side, spell: BattleSpell, accuracyIn: number, a: { target?: "mage" | "summon"; directive?: SummonDirective }) {
    const c = s[side];
    const foe = otherSide(side);
    let sp = spell;
    if (s.terrain.key === "chaos_crucible") {
      const j = () => 1 - cfg.terrain.chaosJitter + rand() * 2 * cfg.terrain.chaosJitter;
      const lo = spell.damageMin * j();
      sp = { ...spell, damageMin: lo, damageMax: Math.max(lo, spell.damageMax * j()), mpCost: spell.mpCost * j() };
    }
    const profile = spell.castType === "Trap" ? trapProfile(spell) : null;
    const hiddenTrap = profile?.visibility === "hidden";
    emit("cast", side, { spellId: spell.id, name: spell.name }, hiddenTrap ? side : "all");

    let mpCost = mpCostOf(s, sp, cfg);
    changeWill(side, -willCostOf(sp), true);
    const band = willBand(c, cfg);
    if (band === "failing") mpCost *= cfg.knockoff.mpCost;
    spendMp(side, mpCost);
    if (band === "broken") {
      // The spell fires and fails; the MP is gone (Master Doc 2.1).
      emit("cast_failed", side, { spellId: spell.id });
      return;
    }
    if (band === "failing") emit("knockoff", side, { spellId: spell.id });

    if (s[foe].trap && trapProfile(spellOf(foe, s[foe].trap!.spellId)).trigger === "on_opponent_cast") fireTrap(foe);

    const accuracy = clamp(accuracyIn, 0, 1) * (1 - sumEffect(side, "blind"));
    useCharges(side, "blind");
    let ceiling = sp.damageMax;
    const complex = sp.category === "Hybrid" || sp.castType === "Charged" || sp.castType === "Channeled";
    if (s.terrain.key === "arcane_spire" && complex) ceiling *= cfg.terrain.complexityCeiling;
    if (band === "failing") ceiling = sp.damageMin + (ceiling - sp.damageMin) * cfg.knockoff.damageCeiling;
    const power = sp.damageMin + accuracy * (ceiling - sp.damageMin);

    switch (sp.castType) {
      case "Instant":
        applyEffect(side, spell, power, { target: a.target });
        break;
      case "Trap":
        c.trap = { spellId: spell.id, power };
        emit("trap_set", side, {}, hiddenTrap ? side : "all");
        break;
      case "Charged":
      case "Channeled":
        c.charging = { spellId: spell.id, power, kind: sp.castType === "Charged" ? "charged" : "channeled" };
        emit("charge_started", side, { spellId: spell.id, name: spell.name });
        break;
      case "Continuous":
        if (sp.category === "Summon") summon(side, spell, a.directive);
        else startSustained(side, spell, power);
        break;
    }
  }

  function act(side: Side, action: BattleAction) {
    const c = s[side];
    if (action.type === "timeout") {
      // Master Doc 11.8: sustained spells collapse safely, then a random Instant at minimum damage.
      if (c.sustained) endSustained(side, "timeout");
      emit("timeout", side);
      const options = c.deck.filter((x) => x.castType === "Instant" && mpCostOf(s, x, cfg) <= c.mp);
      if (options.length) cast(side, options[Math.floor(rand() * options.length)], cfg.timeoutAccuracy, {});
      return;
    }
    if (action.release && c.sustained) endSustained(side, "released");
    if (action.type === "pass") {
      emit("pass", side);
      return;
    }
    const spell = c.deck.find((x) => x.id === action.spellId);
    if (!spell) throw new BattleError("unknown_spell");
    if (mpCostOf(s, spell, cfg) > c.mp) throw new BattleError("not_enough_mp");
    cast(side, spell, action.accuracy, { target: action.target, directive: action.directive });
  }

  /** Summon resolution, after the owner's action (Build Plan 8.2). */
  function summonAct(side: Side, action: BattleAction) {
    const c = s[side];
    const sm = c.summon;
    if (!sm) return;
    sm.guarding = false;
    let directive: SummonDirective | null = sm.directive;
    if (sm.profile.mode === "controlled") {
      const key = action.type === "timeout" ? undefined : action.summonSkill;
      directive = sm.profile.skills.find((x) => x.key === key)?.directive ?? null;
    }
    if (!directive || c.mp < cfg.summon.skillMp) {
      emit("summon_idle", side, { name: sm.profile.name });
      return;
    }
    spendMp(side, cfg.summon.skillMp);
    changeWill(side, -cfg.summon.skillWill, false);
    if (!c.summon) return; // the skill's MP cost emptied the caster
    emit("summon_acted", side, { name: sm.profile.name, kind: directive });
    if (directive === "defend") {
      sm.guarding = true;
      return;
    }
    const rating = sm.profile.attackRating * (sm.unstable ? cfg.summon.unstableDamage : 1);
    if (directive === "support") {
      heal(side, rating * cfg.summon.supportHeal);
      return;
    }
    if (sm.unstable && rand() < cfg.summon.backlashChance) hurt(side, rating, "summon_turned");
    else hit(side, rating, { element: sm.profile.element, viaSummon: true });
  }

  // ---- upkeep for the side about to act ----

  function startTurn(side: Side) {
    const c = s[side];
    const tier = (id: string) => capTier(spellOf(side, id).tier);
    for (const who of [s.a, s.b]) who.effects = who.effects.filter((x) => x.expiresAfterTurn >= s.turn);
    if (s.terrain.shift && !s.terrain.shift.sustained && s.terrain.shift.expiresAfterTurn < s.turn) s.terrain.shift = null;

    // A round is one turn each; the rotating terrains draw a new element per round.
    const terrain: TerrainDef = TERRAINS[s.terrain.key];
    if (terrain.rotating && s.turn % 2 === 1) {
      s.terrain.roundElement = ELEMENTS[Math.floor(rand() * ELEMENTS.length)];
      emit("terrain_round", side, { element: s.terrain.roundElement });
    }

    if (c.summon) {
      const spell = spellOf(side, c.summon.spellId);
      const upkeep = spell.maintenanceCostPerTurn ?? cfg.sustain.mpPerTurn[tier(spell.id)];
      if (c.mp < upkeep) dismissSummon(side, "mp");
      else {
        spendMp(side, upkeep);
        changeWill(side, -cfg.sustain.willPerTurn[tier(spell.id)], false);
      }
      if (c.summon && s.terrain.key === "volcanic_rift") {
        c.summon.hp -= cfg.terrain.lavaDamage;
        if (c.summon.hp <= 0) dismissSummon(side, "destroyed");
      }
    }

    if (c.sustained) {
      const spell = spellOf(side, c.sustained.spellId);
      const upkeep = spell.maintenanceCostPerTurn ?? cfg.sustain.mpPerTurn[tier(spell.id)];
      if (c.mp < upkeep) endSustained(side, "mp");
      else {
        spendMp(side, upkeep);
        changeWill(side, -cfg.sustain.willPerTurn[tier(spell.id)], false);
        if (c.sustained) {
          c.sustained.turns += 1;
          tickSustained(side);
        }
      }
    }

    if (c.charging && s.status === "active") {
      const { spellId, power, kind } = c.charging;
      const spell = spellOf(side, spellId);
      c.charging = null;
      emit("charge_released", side, { spellId, name: spell.name });
      if (kind === "charged") applyEffect(side, spell, power * cfg.charge.charged);
      else startSustained(side, spell, power * cfg.charge.channeled);
    }
  }

  return { act, summonAct, startTurn, checkWin, finish };
}
