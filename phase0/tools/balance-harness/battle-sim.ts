// Balance harness, Phase 1b: battle simulation (Build Plan 11, task B8).
// Thousands of piloted battles on the real engine and pilot: win rates by
// category, cast type, element and terrain, how battles end, and the share of
// turns each avatar spends in each Will band. No database, no provider calls.
//
//   pnpm harness:battles                 4000 battles
//   pnpm harness:battles --battles 500   fewer
//   pnpm harness:battles --write         also writes reports/battle-sim-<date>.md
import fs from "node:fs";
import path from "node:path";
import { baseSpellStats } from "../../server/base-spells";
import { AVATARS, BATTLE_CONFIG, TERRAIN_KEYS, type AvatarKey } from "../../server/battle/config";
import { createBattle, nextRandom, resolveTurn, willBand } from "../../server/battle/engine";
import { chooseAction, type Playstyle } from "../../server/battle/pilot";
import type { BattleSpell, Side, WillBand } from "../../server/battle/types";
import { computeBudgetSpec, defaultAllocation } from "../../shared/power-budget";
import { CAST_TYPES, CATEGORIES, ELEMENTS, type CastType, type Category, type Element, type Tier } from "../../shared/taxonomy";

const arg = (name: string, fallback: number) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
};
const BATTLES = arg("--battles", 4000);
const DECK = 5;
const r = { rng: arg("--seed", 20261011) };
const rand = () => nextRandom(r);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];

function build(id: string, name: string, tier: Tier, element: Element, category: Category, castType: CastType, secondary: Category | null): BattleSpell {
  const a = defaultAllocation(computeBudgetSpec({ tier, element, category, castType }));
  return {
    id, name, element, category, secondaryCategory: secondary, castType, tier,
    damageMin: a.damage_min, damageMax: a.damage_max, mpCost: a.mp_cost, willCostMin: a.will_cost_min, willCostMax: a.will_cost_max,
    castTimeMs: a.cast_time_ms, scalingFactor: null, mpModifier: null, interruptionThreshold: a.interruption_threshold,
    maintenanceCostPerTurn: a.maintenance_cost_per_turn, drainRatio: a.drain_ratio,
  };
}

// The pool: the 36 platform spells, plus a generated Basic spell for every element, category and cast type.
const platform = baseSpellStats().map((b, i) => build(`base-${i}`, b.name, b.tier, b.element, b.category, b.castType, b.secondary));
const generated: BattleSpell[] = [];
for (const element of ELEMENTS)
  for (const category of CATEGORIES)
    for (const castType of CAST_TYPES) {
      if (category === "Summon" && castType !== "Continuous") continue;
      const secondary = category === "Hybrid" ? pick(["Debuff", "Regen", "Buff", "Defense"] as const) : null;
      generated.push(build(`gen-${element}-${category}-${castType}`, `${element} ${category} ${castType}`, "Basic", element, category, castType, secondary));
    }
const pool = [...platform, ...generated];
const AVATAR_KEYS = Object.keys(AVATARS) as AvatarKey[];
const BANDS: WillBand[] = ["sharp", "steady", "strained", "failing", "broken"];

class Tally {
  rows = new Map<string, { n: number; wins: number }>();
  add(key: string, won: boolean) {
    const row = this.rows.get(key) ?? { n: 0, wins: 0 };
    row.n += 1;
    if (won) row.wins += 1;
    this.rows.set(key, row);
  }
  table(title: string): string {
    const lines = [...this.rows.entries()]
      .sort((x, y) => y[1].wins / y[1].n - x[1].wins / x[1].n)
      .map(([key, v]) => {
        const rate = (100 * v.wins) / v.n;
        return `| ${key} | ${v.n} | ${rate.toFixed(1)}% | ${rate < 40 || rate > 60 ? "outside 40 to 60" : ""} |`;
      });
    return `### ${title}\n\n| | Samples | Win rate | Flag |\n|---|---|---|---|\n${lines.join("\n")}\n`;
  }
}

const byCategory = new Tally();
const byCastType = new Tally();
const byElement = new Tally();
const byTier = new Tally();
const byTerrain = new Tally(); // win rate of the side that moved first
const byAvatar = new Tally();
const byStyle = new Tally();
const dwell = new Map<AvatarKey, Record<WillBand, number>>();
const ends = { defeat: 0, turn_limit: 0, draw: 0 };
let turnsTotal = 0;
let castsTotal = 0;
let failedCasts = 0;
let knockoffs = 0;

const style = (): Playstyle => ({ aggression: rand(), risk: rand(), discipline: rand() });
// A deck nobody would bring cannot hurt anyone: every deck gets at least two damaging spells.
const damaging = pool.filter((s) => ["Attack", "Physical", "Drain", "Hybrid"].includes(s.category));
const deck = (): BattleSpell[] => {
  const out: BattleSpell[] = [];
  while (out.length < DECK) {
    const s = pick(out.length < 2 ? damaging : pool);
    if (!out.some((x) => x.id === s.id)) out.push(s);
  }
  return out;
};
// Minigame accuracy: a spread around 0.6, the default population median.
const accuracy = () => Math.min(1, Math.max(0, 0.6 + (rand() + rand() - 1) * 0.35));
const third = (v: number) => (v < 1 / 3 ? "low" : v < 2 / 3 ? "mid" : "high");

for (let n = 0; n < BATTLES; n++) {
  const avatars: Record<Side, AvatarKey> = { a: pick(AVATAR_KEYS), b: pick(AVATAR_KEYS) };
  const styles: Record<Side, Playstyle> = { a: style(), b: style() };
  const side = (k: Side) => ({ name: k, hp: AVATARS[avatars[k]].hp, mp: AVATARS[avatars[k]].mp, willCapacity: AVATARS[avatars[k]].will, deck: deck() });
  let s = createBattle({ seed: Math.floor(rand() * 2 ** 31), terrain: pick(TERRAIN_KEYS), a: side("a"), b: side("b") });
  const first = s.active;
  const used: Record<Side, Set<string>> = { a: new Set(), b: new Set() };
  while (s.status === "active") {
    const who = s.active;
    const bands = dwell.get(avatars[who]) ?? { sharp: 0, steady: 0, strained: 0, failing: 0, broken: 0 };
    bands[willBand(s[who])] += 1;
    dwell.set(avatars[who], bands);
    const action = chooseAction(s, styles[who], accuracy, rand);
    if (action.type === "cast") used[who].add(action.spellId);
    s = resolveTurn(s, action);
  }
  turnsTotal += s.turn;
  for (const e of s.log) {
    if (e.type === "cast") castsTotal += 1;
    if (e.type === "cast_failed") failedCasts += 1;
    if (e.type === "knockoff") knockoffs += 1;
  }
  const end = s.log.at(-1)!;
  if (s.winner === "draw") ends.draw += 1;
  else if (end.reason === "turn_limit") ends.turn_limit += 1;
  else ends.defeat += 1;
  if (s.winner === "draw") continue;
  byTerrain.add(s.terrain.key, s.winner === first);
  for (const k of ["a", "b"] as const) {
    const won = s.winner === k;
    byAvatar.add(avatars[k], won);
    const v = styles[k];
    byStyle.add(`aggression ${third(v.aggression)}`, won);
    byStyle.add(`risk ${third(v.risk)}`, won);
    byStyle.add(`discipline ${third(v.discipline)}`, won);
    // A spell counts for the side that actually cast it.
    for (const id of used[k]) {
      const spell = s[k].deck.find((x) => x.id === id)!;
      byCategory.add(spell.category, won);
      byCastType.add(spell.castType, won);
      byElement.add(spell.element, won);
      byTier.add(spell.tier, won);
    }
  }
}

const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
const dwellRows = AVATAR_KEYS.filter((k) => dwell.has(k)).map((k) => {
  const d = dwell.get(k)!;
  const total = BANDS.reduce((sum, b) => sum + d[b], 0);
  return `| ${AVATARS[k].name} (${AVATARS[k].will}) | ${BANDS.map((b) => pct(d[b], total)).join(" | ")} |`;
});

const report = `# Battle simulation, ${new Date().toISOString().slice(0, 10)}

${BATTLES} piloted battles, decks of ${DECK} (at least two damaging spells) drawn from ${pool.length} spells (${platform.length} platform, ${generated.length} generated Basic), random terrain, avatar and playstyle. Engine config as committed (turn limit ${BATTLE_CONFIG.maxTurns}).

## How battles end

| | |
|---|---|
| Average length | ${(turnsTotal / BATTLES).toFixed(1)} turns |
| Ended by defeat | ${pct(ends.defeat, BATTLES)} |
| Ended at the turn limit | ${pct(ends.turn_limit, BATTLES)} |
| Draws | ${pct(ends.draw, BATTLES)} |
| Casts that failed (Broken) | ${pct(failedCasts, castsTotal)} |
| Casts knocked off (Failing) | ${pct(knockoffs, castsTotal)} |

## Will band dwell time (share of a side's turns begun in each band)

| Avatar (base Will) | ${BANDS.join(" | ")} |
|---|---|---|---|---|---|
${dwellRows.join("\n")}

## Win rates

A spell counts toward the side that cast it at least once. Anything outside 40 to 60 percent is flagged (Build Plan 11).

${byCategory.table("By category")}
${byCastType.table("By cast type")}
${byElement.table("By element")}
${byTier.table("By tier")}
${byAvatar.table("By avatar")}
${byStyle.table("By playstyle")}
${byTerrain.table("First mover, by terrain")}
`;

console.log(report);
if (process.argv.includes("--write")) {
  const file = path.resolve(import.meta.dirname, `reports/battle-sim-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, report);
  console.log(`Written: ${file}`);
}
