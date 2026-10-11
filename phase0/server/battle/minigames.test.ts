// Build Plan 16: replay determinism from seed plus events; forged or implausible
// streams score as the minimum. Plus the n/(n+10) piloted sampling (B4).
import { describe, it, expect } from "vitest";
import {
  MINIGAME_GROUPS,
  median,
  minigameGroupFor,
  minigameLayout,
  pilotedAccuracy,
  scoreMinigame,
  type MinigameEvent,
  type MinigameGroup,
  type MinigameLayout,
} from "./minigames";

const layoutOf = <G extends MinigameGroup>(group: G, seed = 11) => minigameLayout(group, seed) as Extract<MinigameLayout, { group: G }>;
const tap = (t: number): MinigameEvent => ({ type: "tap", t });
const key = (t: number, k: number): MinigameEvent => ({ type: "key", t, key: k });

/** A good human run for each group: near the marks, never exactly on them. */
function goodRun(group: MinigameGroup, seed = 11): MinigameEvent[] {
  const l = minigameLayout(group, seed);
  switch (l.group) {
    case "timing":
      return l.targetsMs.map((t, i) => tap(t + 20 + i * 7));
    case "pattern":
      return l.pattern.map((k, i) => key(l.showMs + 300 + i * (310 + i * 13), k));
    case "rapid":
      return Array.from({ length: 24 }, (_, i) => tap(100 + i * 110 + (i % 3) * 9));
    case "hold":
      return [{ type: "down", t: 200 }, { type: "up", t: 200 + l.targetMs + 40 }];
    case "reaction":
      return [tap(l.cueMs + 230)];
    case "sequence":
      return l.keys.map((k, i) => key(l.beatsMs[i] + 30 + i * 5, k));
  }
}

describe("minigame layout and scoring", () => {
  it("maps every element to its group, and Physical to hold", () => {
    expect(minigameGroupFor({ element: "Fire", category: "Attack" })).toBe("timing");
    expect(minigameGroupFor({ element: "Frost", category: "Attack" })).toBe("pattern");
    expect(minigameGroupFor({ element: "Wind", category: "Attack" })).toBe("rapid");
    expect(minigameGroupFor({ element: "Earth", category: "Attack" })).toBe("hold");
    expect(minigameGroupFor({ element: "Void", category: "Attack" })).toBe("reaction");
    expect(minigameGroupFor({ element: "Light", category: "Attack" })).toBe("sequence");
    expect(minigameGroupFor({ element: "Fire", category: "Physical" })).toBe("hold");
  });

  it("derives the layout from the seed alone", () => {
    for (const group of MINIGAME_GROUPS) {
      expect(minigameLayout(group, 42)).toEqual(minigameLayout(group, 42));
    }
    expect(minigameLayout("timing", 1)).not.toEqual(minigameLayout("timing", 2));
    expect(minigameLayout("pattern", 1)).not.toEqual(minigameLayout("pattern", 3));
  });

  it("scores the same events the same way every time, and a good run well", () => {
    for (const group of MINIGAME_GROUPS) {
      const events = goodRun(group);
      const first = scoreMinigame(group, 11, events);
      expect(scoreMinigame(group, 11, events)).toEqual(first);
      expect(first.plausible, group).toBe(true);
      expect(first.accuracy, group).toBeGreaterThan(0.7);
      expect(first.accuracy).toBeLessThanOrEqual(1);
    }
  });

  it("scores the same events against another seed differently", () => {
    expect(scoreMinigame("timing", 12, goodRun("timing", 11)).accuracy).toBeLessThan(scoreMinigame("timing", 11, goodRun("timing", 11)).accuracy);
  });

  it("scores no input, and a jumped cue, as zero without calling it implausible", () => {
    for (const group of MINIGAME_GROUPS) expect(scoreMinigame(group, 11, [])).toEqual({ accuracy: 0, plausible: true });
    const l = layoutOf("reaction");
    expect(scoreMinigame("reaction", 11, [tap(l.cueMs - 50)])).toEqual({ accuracy: 0, plausible: true });
  });

  it("grades by error: closer is better", () => {
    const l = layoutOf("timing");
    const at = (offset: number) => scoreMinigame("timing", 11, l.targetsMs.map((t) => tap(t + offset))).accuracy;
    expect(at(30)).toBeGreaterThan(at(120));
    expect(at(400)).toBe(0);
    const h = layoutOf("hold");
    const held = (ms: number) => scoreMinigame("hold", 11, [{ type: "down", t: 100 }, { type: "up", t: 100 + ms }]).accuracy;
    expect(held(h.targetMs)).toBe(1);
    expect(held(h.targetMs * 0.75)).toBeCloseTo(0.5);
    const p = layoutOf("pattern");
    const wrong = p.pattern.map((k, i) => key(p.showMs + 300 + i * 333, i === 0 ? (k + 1) % p.symbols : k));
    expect(scoreMinigame("pattern", 11, wrong).accuracy).toBeCloseTo(0.8);
  });
});

describe("forged and implausible input scores the minimum", () => {
  const min = (group: MinigameGroup, events: unknown, reason: string) => {
    const score = scoreMinigame(group, 11, events);
    expect(score).toEqual({ accuracy: 0, plausible: false, reason });
  };

  it("perfect timing on every target", () => {
    min("timing", layoutOf("timing").targetsMs.map(tap), "too_perfect");
    const s = layoutOf("sequence");
    min("sequence", s.keys.map((k, i) => key(s.beatsMs[i], k)), "too_perfect");
  });

  it("a reaction faster than a human", () => {
    min("reaction", [tap(layoutOf("reaction").cueMs + 40)], "inhuman_reaction");
  });

  it("taps faster or more regular than a human, or too many of them", () => {
    min("rapid", Array.from({ length: 30 }, (_, i) => tap(100 + i * 20)), "too_fast");
    min("rapid", Array.from({ length: 24 }, (_, i) => tap(100 + i * 100)), "too_regular");
    min("rapid", Array.from({ length: 50 }, (_, i) => tap(50 + i * 56 + (i % 2) * 5)), "too_many");
    min("timing", [...layoutOf("timing").targetsMs.flatMap((t) => [tap(t - 100), tap(t + 15)]), tap(50)].sort((a, b) => a.t - b.t), "too_many");
  });

  it("events outside the minigame, out of order, or malformed", () => {
    min("rapid", [tap(999_999)], "out_of_range");
    min("rapid", [tap(layoutOf("rapid").durationMs + 1)], "out_of_range");
    min("rapid", [tap(500), tap(300)], "out_of_order");
    min("rapid", [{ type: "tap", t: -5 }], "out_of_range");
    min("rapid", "accuracy: 1", "out_of_range");
    min("rapid", [{ type: "tap", t: 100, accuracy: 1 }, { type: "win" }], "out_of_range");
    min("rapid", Array.from({ length: 500 }, (_, i) => tap(i)), "out_of_range");
  });
});

describe("piloted accuracy", () => {
  it("plays at the population median with no samples", () => {
    expect(pilotedAccuracy([], 0.6, () => 0.9)).toBe(0.6);
  });

  it("blends a drawn sample toward the median by n / (n + 10)", () => {
    expect(pilotedAccuracy([1], 0.6, () => 0)).toBeCloseTo((1 / 11) * 1 + (10 / 11) * 0.6);
    const ten = Array.from({ length: 10 }, () => 0.9);
    expect(pilotedAccuracy(ten, 0.5, () => 0.4)).toBeCloseTo(0.7);
    const many = Array.from({ length: 990 }, () => 0.9);
    expect(pilotedAccuracy(many, 0.5, () => 0.4)).toBeCloseTo(0.896);
  });

  it("draws with the generator it is given", () => {
    const samples = [0.1, 0.5, 0.9];
    expect(pilotedAccuracy(samples, 0.5, () => 0)).toBeLessThan(pilotedAccuracy(samples, 0.5, () => 0.99));
  });

  it("computes a median", () => {
    expect(median([])).toBeNull();
    expect(median([0.9, 0.1, 0.5])).toBe(0.5);
    expect(median([0.2, 0.4])).toBeCloseTo(0.3);
  });
});
