// Battle values the client may see (Phase 1b). Avatars carry HP and MP only:
// Will is never shown, not even at avatar selection (decision F10). The Will
// base of each avatar lives in server/battle/config.ts.

import type { Tier } from "./taxonomy";

export const BATTLE = {
  deckMin: 3,
  deckMax: 6,
  /**
   * Tiers a deck may hold. Master Doc 6.1 opens Advanced at Circle 4 and Mega at
   * Circle 6, and Circles are not built yet, so everyone is at Basic. A Mega attack
   * (141 to 200) would end a 100 health battle on its first turn.
   */
  deckTiers: ["Basic"] as readonly Tier[],
  /** Turn timer. On expiry the server casts a random Instant at minimum damage (Master Doc 11.8). */
  turnMs: 45_000,
  /** A further silence this long after the timer forfeits. */
  forfeitMs: 60_000,
  /** Under this much turn time left, a cast skips its minigame and resolves at mid-range. */
  autoResolveMs: 5_000,
} as const;

/** Master Doc 13. Only the default avatars can be picked until unlocks exist. */
export const AVATAR_CHOICES = [
  { key: "ashen", name: "The Ashen", hp: 100, mp: 100, note: "Balanced in every element" },
  { key: "emberveil", name: "Emberveil", hp: 90, mp: 110, note: "Drawn to Fire" },
  { key: "tidecaller", name: "Tidecaller", hp: 95, mp: 120, note: "Drawn to Water" },
  { key: "galeborn", name: "Galeborn", hp: 85, mp: 105, note: "Drawn to Wind" },
  { key: "stonewarden", name: "Stonewarden", hp: 120, mp: 90, note: "Drawn to Earth" },
] as const;

export type AvatarChoice = (typeof AVATAR_CHOICES)[number]["key"];
export const AVATAR_CHOICE_KEYS = AVATAR_CHOICES.map((a) => a.key) as [AvatarChoice, ...AvatarChoice[]];

export const BATTLE_MESSAGES = {
  NO_DECK: "Choose a deck before you fight.",
  DECK_SIZE: `A deck holds ${BATTLE.deckMin} to ${BATTLE.deckMax} spells.`,
  DECK_SPELL: "One of those spells cannot go in your deck.",
  NOT_FOUND: "That battle does not exist.",
  NOT_YOUR_TURN: "It is not your turn.",
  FINISHED: "That battle is over.",
  CANNOT_CAST: "You cannot cast that right now.",
  NO_PENDING: "There is no cast waiting on you.",
  CONFLICT: "That turn was already played. Refresh the battle.",
  NO_OPPONENT: "That mage has no deck to fight.",
} as const;
