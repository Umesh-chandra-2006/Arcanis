// Server-scored minigames (Build Plan 8.4, task B3). The client never sends an
// accuracy number. The server issues a seed; the seed fixes the layout; the
// client sends raw input events; `scoreMinigame` replays them against the
// layout. Input no human could produce scores as the minimum, never as an error.
import { z } from "zod";
import type { Category, Element } from "../../shared/taxonomy";
import { nextRandom } from "./engine";

export const MINIGAME_GROUPS = ["timing", "pattern", "rapid", "hold", "reaction", "sequence"] as const;
export type MinigameGroup = (typeof MINIGAME_GROUPS)[number];

/** Build Plan 8.4. Earth and any Physical spell use hold and release. */
const GROUP_BY_ELEMENT: Record<Element, MinigameGroup> = {
  Fire: "timing", Lightning: "timing", Chaos: "timing",
  Water: "pattern", Frost: "pattern", Nature: "pattern",
  Wind: "rapid",
  Earth: "hold",
  Void: "reaction", Shadow: "reaction", Arcane: "reaction",
  Light: "sequence",
};

export function minigameGroupFor(spell: { element: Element; category: Category }): MinigameGroup {
  return spell.category === "Physical" ? "hold" : GROUP_BY_ELEMENT[spell.element];
}

/** Tunable; the plausibility floors are human limits, not balance values. */
export const MINIGAME_CONFIG = {
  /** Slack added to the layout's duration before the server stops accepting input. */
  graceMs: 4000,
  /** No two inputs closer than this. */
  minGapMs: 45,
  /** Fewer than this many ms of spread across 6 or more gaps is a machine. */
  regularityMs: 3,
  timing: { targets: 3, firstMs: 900, gapMs: [700, 1300] as const, windowMs: 250, perfectMs: 2 },
  pattern: { length: 5, symbols: 4, showMs: 2500, inputMs: 5000 },
  rapid: { durationMs: 3000, targetTaps: 24, maxTaps: 45 },
  hold: { targetMs: [800, 2200] as const, toleranceShare: 0.5, durationMs: 4000 },
  reaction: { cueMs: [1000, 3000] as const, floorMs: 100, bestMs: 180, worstMs: 700, durationMs: 4500 },
  sequence: { length: 6, keys: 4, firstMs: 1000, beatMs: [450, 700] as const, windowMs: 300 },
  /** Auto-resolve under 5 seconds left on the turn timer: mid-range, never stored as a sample. */
  autoResolveAccuracy: 0.5,
};

export type MinigameLayout =
  | { group: "timing"; durationMs: number; targetsMs: number[]; windowMs: number }
  | { group: "pattern"; durationMs: number; pattern: number[]; symbols: number; showMs: number }
  | { group: "rapid"; durationMs: number; targetTaps: number }
  | { group: "hold"; durationMs: number; targetMs: number }
  | { group: "reaction"; durationMs: number; cueMs: number }
  | { group: "sequence"; durationMs: number; keys: number[]; beatsMs: number[]; windowMs: number };

export const MinigameEventSchema = z.object({
  type: z.enum(["tap", "down", "up", "key"]),
  /** Milliseconds since the minigame started, on the client's clock. */
  t: z.number().finite().min(0).max(120_000),
  key: z.number().int().min(0).max(9).optional(),
});
export const MinigameEventsSchema = z.array(MinigameEventSchema).max(120);
export type MinigameEvent = z.infer<typeof MinigameEventSchema>;

/** The layout a seed produces. Sent to the client: it has to draw the thing. */
export function minigameLayout(group: MinigameGroup, seed: number): MinigameLayout {
  const C = MINIGAME_CONFIG;
  const r = { rng: seed >>> 0 };
  const between = ([lo, hi]: readonly [number, number]) => Math.round(lo + nextRandom(r) * (hi - lo));
  const pick = (n: number) => Math.floor(nextRandom(r) * n);
  switch (group) {
    case "timing": {
      const targetsMs: number[] = [];
      let t = C.timing.firstMs;
      for (let i = 0; i < C.timing.targets; i++) {
        t += between(C.timing.gapMs);
        targetsMs.push(t);
      }
      return { group, targetsMs, windowMs: C.timing.windowMs, durationMs: t + 600 };
    }
    case "pattern":
      return {
        group,
        pattern: Array.from({ length: C.pattern.length }, () => pick(C.pattern.symbols)),
        symbols: C.pattern.symbols,
        showMs: C.pattern.showMs,
        durationMs: C.pattern.showMs + C.pattern.inputMs,
      };
    case "rapid":
      return { group, durationMs: C.rapid.durationMs, targetTaps: C.rapid.targetTaps };
    case "hold":
      return { group, targetMs: between(C.hold.targetMs), durationMs: C.hold.durationMs };
    case "reaction":
      return { group, cueMs: between(C.reaction.cueMs), durationMs: C.reaction.durationMs };
    case "sequence": {
      const keys: number[] = [];
      const beatsMs: number[] = [];
      let t = C.sequence.firstMs;
      for (let i = 0; i < C.sequence.length; i++) {
        keys.push(pick(C.sequence.keys));
        beatsMs.push(t);
        t += between(C.sequence.beatMs);
      }
      return { group, keys, beatsMs, windowMs: C.sequence.windowMs, durationMs: t + 400 };
    }
  }
}

export interface MinigameScore {
  /** 0 to 1. An implausible stream scores 0, the minimum. */
  accuracy: number;
  plausible: boolean;
  reason?: "out_of_range" | "out_of_order" | "too_fast" | "too_many" | "too_regular" | "too_perfect" | "inhuman_reaction";
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const reject = (reason: NonNullable<MinigameScore["reason"]>): MinigameScore => ({ accuracy: 0, plausible: false, reason });

function spread(values: number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
}

/** Replays the events against the layout the seed produces. Deterministic. */
export function scoreMinigame(group: MinigameGroup, seed: number, rawEvents: unknown): MinigameScore {
  const C = MINIGAME_CONFIG;
  const parsed = MinigameEventsSchema.safeParse(rawEvents);
  if (!parsed.success) return reject("out_of_range");
  const events = parsed.data;
  const layout = minigameLayout(group, seed);

  if (events.some((e) => e.t > layout.durationMs)) return reject("out_of_range");
  for (let i = 1; i < events.length; i++) if (events[i].t < events[i - 1].t) return reject("out_of_order");
  // A press and its release are one gesture; every other pair of inputs needs a human gap.
  const presses = events.filter((e) => e.type !== "up");
  const gaps = presses.slice(1).map((e, i) => e.t - presses[i].t);
  if (gaps.some((g) => g < C.minGapMs)) return reject("too_fast");
  if (gaps.length >= 6 && spread(gaps) < C.regularityMs) return reject("too_regular");

  switch (layout.group) {
    case "timing": {
      const taps = events.filter((e) => e.type === "tap").map((e) => e.t);
      if (taps.length > layout.targetsMs.length + 2) return reject("too_many");
      const free = [...taps];
      const errors = layout.targetsMs.map((target) => {
        if (!free.length) return Infinity;
        let best = 0;
        for (let i = 1; i < free.length; i++) if (Math.abs(free[i] - target) < Math.abs(free[best] - target)) best = i;
        return Math.abs(free.splice(best, 1)[0] - target);
      });
      if (errors.every((e) => e <= C.timing.perfectMs)) return reject("too_perfect");
      const accuracy = errors.reduce((sum, e) => sum + clamp01(1 - e / layout.windowMs), 0) / errors.length;
      return { accuracy, plausible: true };
    }
    case "pattern": {
      const keys = events.filter((e) => e.type === "key");
      if (keys.length > layout.pattern.length + 2) return reject("too_many");
      const right = layout.pattern.filter((symbol, i) => keys[i]?.key === symbol).length;
      return { accuracy: right / layout.pattern.length, plausible: true };
    }
    case "rapid": {
      const taps = events.filter((e) => e.type === "tap").length;
      if (taps > C.rapid.maxTaps) return reject("too_many");
      return { accuracy: clamp01(taps / layout.targetTaps), plausible: true };
    }
    case "hold": {
      const down = events.find((e) => e.type === "down");
      const up = down && events.find((e) => e.type === "up" && e.t >= down.t);
      if (!down || !up) return { accuracy: 0, plausible: true };
      const error = Math.abs(up.t - down.t - layout.targetMs);
      return { accuracy: clamp01(1 - error / (layout.targetMs * C.hold.toleranceShare)), plausible: true };
    }
    case "reaction": {
      const tap = events.find((e) => e.type === "tap");
      if (!tap) return { accuracy: 0, plausible: true };
      const reaction = tap.t - layout.cueMs;
      if (reaction < 0) return { accuracy: 0, plausible: true }; // jumped the cue
      if (reaction < C.reaction.floorMs) return reject("inhuman_reaction");
      return { accuracy: clamp01(1 - (reaction - C.reaction.bestMs) / (C.reaction.worstMs - C.reaction.bestMs)), plausible: true };
    }
    case "sequence": {
      const keys = events.filter((e) => e.type === "key");
      if (keys.length > layout.keys.length + 2) return reject("too_many");
      const errors: number[] = [];
      let total = 0;
      layout.keys.forEach((key, i) => {
        const e = keys[i];
        if (!e || e.key !== key) return;
        const error = Math.abs(e.t - layout.beatsMs[i]);
        errors.push(error);
        if (error <= layout.windowMs) total += 1 - 0.5 * (error / layout.windowMs);
      });
      if (errors.length === layout.keys.length && errors.every((e) => e <= C.timing.perfectMs)) return reject("too_perfect");
      return { accuracy: total / layout.keys.length, plausible: true };
    }
  }
}

// ---- piloted accuracy (Build Plan 8.5, task B4) ----

/** Harness defaults, used until real results exist for a group. */
export const DEFAULT_POPULATION_MEDIAN: Record<MinigameGroup, number> = {
  timing: 0.6, pattern: 0.6, rapid: 0.6, hold: 0.6, reaction: 0.6, sequence: 0.6,
};

export const PILOT_SAMPLE_WEIGHT = 10;

/**
 * accuracy = w * owner_sample + (1 - w) * population_median, w = n / (n + 10).
 * With no samples the piloted side plays at the median. `rand` must be the
 * battle's seeded generator so the battle stays reproducible.
 */
export function pilotedAccuracy(ownerSamples: readonly number[], populationMedian: number, rand: () => number): number {
  const n = ownerSamples.length;
  if (!n) return populationMedian;
  const sample = ownerSamples[Math.floor(rand() * n)];
  const w = n / (n + PILOT_SAMPLE_WEIGHT);
  return clamp01(w * sample + (1 - w) * populationMedian);
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
