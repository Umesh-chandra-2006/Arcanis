// The only shape of a battle that may leave the server. It carries no Will
// number, capacity, cost or percentage for either side: the viewer's own Will
// reaches them only as `feedback` events with a band key (Master Doc 2.1).
import { TERRAINS } from "./config";
import { castableSpells } from "./engine";
import type { BattleEvent, BattleState, Combatant, Side } from "./types";
import type { Element } from "../../shared/taxonomy";

export type PublicBattleEvent = Omit<BattleEvent, "visibleTo">;

interface PublicCombatant {
  name: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  chargingSpellId: string | null;
  sustainedSpellId: string | null;
  /** For the opponent: true only when a visible trap is set. Never says which spell. */
  trapSet: boolean;
  summon: { spellId: string; name: string; hp: number; maxHp: number; unstable: boolean } | null;
  effects: Array<{ kind: string; spellId: string }>;
}

export interface BattleView {
  turn: number;
  you: Side;
  yourTurn: boolean;
  status: BattleState["status"];
  winner: BattleState["winner"];
  terrain: { key: string; name: string; shiftElement: Element | null; roundElement: Element | null };
  self: PublicCombatant & { trapSpellId: string | null; castable: Array<{ spellId: string; mpCost: number }> };
  opponent: PublicCombatant;
  events: PublicBattleEvent[];
}

function publicCombatant(c: Combatant, trapSet: boolean): PublicCombatant {
  return {
    name: c.name,
    hp: Math.max(0, c.hp),
    maxHp: c.maxHp,
    mp: c.mp,
    maxMp: c.maxMp,
    chargingSpellId: c.charging?.spellId ?? null,
    sustainedSpellId: c.sustained?.spellId ?? null,
    trapSet,
    summon: c.summon
      ? { spellId: c.summon.spellId, name: c.summon.profile.name, hp: Math.max(0, c.summon.hp), maxHp: c.summon.profile.hp, unstable: c.summon.unstable }
      : null,
    effects: c.effects.map((x) => ({ kind: x.kind, spellId: x.source })),
  };
}

export function toBattleView(s: BattleState, viewer: Side): BattleView {
  const self = s[viewer];
  const foe = s[viewer === "a" ? "b" : "a"];
  const foeTrap = foe.trap ? foe.deck.find((x) => x.id === foe.trap!.spellId) : null;
  // A hidden trap shows nothing; Shadow Labyrinth hides even a visible one (Master Doc 10.1).
  const foeTrapShown = !!foeTrap && (foeTrap.trap?.visibility ?? "visible") === "visible" && s.terrain.key !== "shadow_labyrinth";
  return {
    turn: s.turn,
    you: viewer,
    yourTurn: s.status === "active" && s.active === viewer,
    status: s.status,
    winner: s.winner,
    terrain: {
      key: s.terrain.key,
      name: TERRAINS[s.terrain.key].name,
      shiftElement: s.terrain.shift?.element ?? null,
      roundElement: s.terrain.roundElement,
    },
    self: {
      ...publicCombatant(self, !!self.trap),
      trapSpellId: self.trap?.spellId ?? null,
      castable: s.active === viewer ? castableSpells(s) : [],
    },
    opponent: publicCombatant(foe, foeTrapShown),
    events: s.log.filter((e) => e.visibleTo === "all" || e.visibleTo === viewer).map(({ visibleTo: _visibleTo, ...rest }) => rest),
  };
}
