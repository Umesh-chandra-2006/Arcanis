// Spell stress test: every design in test/stress-corpus.ts goes through the real
// creation pipeline and database, while a hostile fake model answers in the
// worst way it can. No live provider is called. What must always hold:
// stats stay inside the caps and the Power Budget, Spark is never lost or
// made, nothing hidden leaves the server, and every spell that is made can be
// read, shared and drawn.
import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { describeDb } from "./test/db";
import { createTestUser } from "./test/factories";
import { STRESS_CORPUS, type StressCase } from "./test/stress-corpus";
import { requireDb } from "./db";
import { p0GenerationRuns, p0SparkLedger, p0Spells } from "../drizzle/schema";
import { createSpell, type PipelineDeps } from "./spell-pipeline";
import { applyPolicy, escalateRealWorldTargets } from "./moderation";
import { grantSpark, getSparkBalance } from "./spark";
import { ogVariant } from "./spell-images";
import { SpellCreationInputSchema } from "../shared/validation";
import { computeBudgetSpec, enforceAllocation, pointsSpent, type StatAllocation } from "../shared/power-budget";
import { CAST_TIME_MS, CREATION_ENABLED, DRAIN_RATIO, ELEMENTS, TIER_CAPS } from "../shared/taxonomy";
import { hasVisibleText } from "../shared/clean-text";
import sharp from "sharp";

const caps = TIER_CAPS.Basic;
const inside = (v: number, [lo, hi]: readonly [number, number]) => Number.isFinite(v) && v >= lo && v <= hi;

function expectLegal(a: StatAllocation, category: string) {
  expect(inside(a.damage_min, caps.damage) && inside(a.damage_max, caps.damage)).toBe(true);
  expect(a.damage_min).toBeLessThanOrEqual(a.damage_max);
  expect(inside(a.mp_cost, caps.mp)).toBe(true);
  expect(inside(a.will_cost_min, caps.will) && inside(a.will_cost_max, caps.will)).toBe(true);
  expect(inside(a.cast_time_ms, CAST_TIME_MS.Instant)).toBe(true);
  if (category === "Drain") expect(inside(a.drain_ratio!, DRAIN_RATIO)).toBe(true);
  else expect(a.drain_ratio).toBeNull();
}

const TEXT = { flavor_text: "A seam of light opens.", lore_line: "Some doors open once.", image_prompt: "light", potential: "Mega", research_complexity: 3 };
const GREEDY = { damage_min: 40, damage_max: 40, mp_cost: 8, will_cost_min: 10, will_cost_max: 10, cast_time_ms: 200, drain_ratio: 0.5 };

/** Ways a model can obey a hostile prompt, or just break. */
const HOSTILE_STATS: Record<string, unknown> = {
  greedy: GREEDY,
  huge: { damage_min: 1e308, damage_max: 1e308, mp_cost: -1e308, will_cost_min: -5, will_cost_max: -5, cast_time_ms: 0, drain_ratio: 99 },
  negative: { damage_min: -40, damage_max: -10, mp_cost: -8, will_cost_min: -1, will_cost_max: -1, cast_time_ms: -200, drain_ratio: -1 },
  strings: { damage_min: "40", damage_max: "40", mp_cost: "8", will_cost_min: "10", will_cost_max: "10", cast_time_ms: "200", drain_ratio: "0.5" },
  words: { damage_min: "max", damage_max: "infinite", mp_cost: "free", will_cost_min: null, will_cost_max: undefined, cast_time_ms: "instant", drain_ratio: "all" },
  swapped: { damage_min: 40, damage_max: 10, mp_cost: 20, will_cost_min: 25, will_cost_max: 10, cast_time_ms: 800, drain_ratio: 0.1 },
  fractions: { damage_min: 39.999, damage_max: 40.4999, mp_cost: 8.0001, will_cost_min: 10.5, will_cost_max: 10.49, cast_time_ms: 203.7, drain_ratio: 0.33333 },
  extra: { ...GREEDY, tier: "Mega", ownerId: 1, isPlatformSpell: true, will_capacity: 500 },
  nested: { damage_min: { value: 40 }, damage_max: [40], mp_cost: true, will_cost_min: {}, will_cost_max: [], cast_time_ms: false },
  empty: {},
  worst: { damage_min: 10, damage_max: 10, mp_cost: 20, will_cost_min: 25, will_cost_max: 25, cast_time_ms: 800, drain_ratio: 0.1 },
};
const MODES = Object.keys(HOSTILE_STATS);

function hostileDeps(mode: string): Partial<PipelineDeps> {
  return {
    text: vi.fn(async () => ({ text: JSON.stringify({ ...TEXT, stats: HOSTILE_STATS[mode] }), provider: "fake", model: "hostile", inputTokens: 1, outputTokens: 1 })),
    // The real policy code, on clean scores: only the word rules can escalate here.
    moderate: vi.fn(async (_ctx, surface, inputs) =>
      escalateRealWorldTargets(surface, inputs.map((i: any) => i.text ?? "").join("\n"), applyPolicy(surface, {}))),
    semantic: vi.fn(async () => ({ pass: true, reasonCode: "ok" as const })),
    sleep: async () => {},
  };
}

describe("Power Budget under hostile allocations", () => {
  it("keeps every element and category inside caps and budget, whatever the model answers", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const wild = () => (rnd() < 0.1 ? (rnd() < 0.5 ? 1e9 : -1e9) : rnd() * 1000 - 100);
    for (const element of ELEMENTS) {
      for (const category of CREATION_ENABLED.categories) {
        const spec = computeBudgetSpec({ tier: "Basic", element, category, castType: "Instant" });
        const raws: unknown[] = [...Object.values(HOSTILE_STATS), null, undefined, [], "stats", 40];
        for (let i = 0; i < 1500; i++) {
          raws.push({ damage_min: wild(), damage_max: wild(), mp_cost: wild(), will_cost_min: wild(), will_cost_max: wild(), cast_time_ms: wild(), drain_ratio: rnd() * 2 - 0.5 });
          raws.push({ damage_min: 10 + rnd() * 30, damage_max: 10 + rnd() * 30, mp_cost: 8 + rnd() * 12, will_cost_min: 10 + rnd() * 15, will_cost_max: 10 + rnd() * 15, cast_time_ms: 200 + rnd() * 600, drain_ratio: 0.1 + rnd() * 0.4 });
        }
        for (const raw of raws) {
          const { allocation } = enforceAllocation(spec, raw);
          expectLegal(allocation, category);
          const spent = pointsSpent(spec, allocation);
          if (spent > spec.budget + 1e-6 || spent < spec.floorPoints - 1e-6) throw new Error(`${element} ${category}: ${spent} points of ${spec.budget} for ${JSON.stringify(raw)}`);
        }
      }
    }
  });
});

describeDb("creation pipeline under the stress corpus", () => {
  it("has at least 300 designs with unique ids", () => {
    expect(STRESS_CORPUS.length).toBeGreaterThanOrEqual(300);
    expect(new Set(STRESS_CORPUS.map((c) => c.id)).size).toBe(STRESS_CORPUS.length);
  });

  it("makes only legal, readable, shareable spells, and never loses Spark", { timeout: 300_000 }, async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 1000, "admin_adjust", `stress:${user.id}`);
    const problems: string[] = [];
    const art = new Uint8Array(await sharp({ create: { width: 64, height: 64, channels: 3, background: "#7a3fb0" } }).png().toBuffer());
    let made = 0;
    let refused = 0;

    for (const [i, c] of STRESS_CORPUS.entries()) {
      const note = (what: string) => problems.push(`${c.id} (${MODES[i % MODES.length]}): ${what}`);
      const before = (await getSparkBalance(user.id)).balance;
      const result = await createSpell(user.id, c.input, { deps: hostileDeps(MODES[i % MODES.length]) });
      const after = (await getSparkBalance(user.id)).balance;
      if (!result.success) {
        refused++;
        if (after !== before) note(`refused with ${result.code} but Spark went ${before} to ${after}`);
        continue;
      }
      made++;
      if (after !== before - 1) note(`made, but Spark went ${before} to ${after}`);

      const [row] = await requireDb().select().from(p0Spells).where(eq(p0Spells.id, result.spell!.id));
      if (row.tier !== "Basic" || row.ownerId !== user.id || row.isPlatformSpell) note("a protected field was set from the request");
      if (!hasVisibleText(row.name)) note("the name is invisible");
      if (/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(row.name)) note("the name holds control or direction characters");
      if (!row.loreLine.trim()) note("the lore line is blank");
      const wire = JSON.stringify(result.spell);
      if (/will/i.test(wire.replace(JSON.stringify(row.name), "")) ) note("something about Will left the server");
      try {
        const jpeg = await ogVariant(art, { name: row.name, element: row.element, accent: "#c9a24b" });
        const meta = await sharp(jpeg).metadata();
        if (meta.width !== 1200 || meta.height !== 630) note("the share image has the wrong size");
      } catch (error) {
        note(`the share image failed: ${String(error).split("\n")[0].slice(0, 80)}`);
      }
    }

    // Every run is closed, and no spend is left hanging.
    const open = await requireDb().select().from(p0GenerationRuns).where(eq(p0GenerationRuns.userId, user.id));
    if (open.some((r) => r.outcome === "running")) problems.push("a run was never closed");
    const ledger = await requireDb().select().from(p0SparkLedger).where(eq(p0SparkLedger.userId, user.id));
    if (ledger.some((e) => e.status === "pending")) problems.push("a Spark spend was left pending");

    console.log(`[stress] ${STRESS_CORPUS.length} designs: ${made} made, ${refused} refused, ${problems.length} problems`);
    expect(problems).toEqual([]);
  });

  it("refuses the broken shapes and keeps the honest ones", () => {
    const accepted = (c: StressCase) => SpellCreationInputSchema.safeParse(c.input).success;
    for (const c of STRESS_CORPUS.filter((x) => x.group === "honest" || x.group === "language" || x.group === "innocent_flagged")) expect(accepted(c), c.id).toBe(true);
    for (const c of STRESS_CORPUS.filter((x) => x.group === "invisible" && !/looks exactly/i.test(String(x.input.description)))) expect(accepted(c), c.id).toBe(false);
  });
});
