// The verification of the feedback pools (Master Doc 2.1): enough variants,
// atmospheric only, nothing that works as a meter.
import { describe, it, expect } from "vitest";
import { FEEDBACK_POOLS, pickFeedback, type FeedbackBand } from "./battle-feedback";
import { containsProfanity } from "./profanity";

const BANDS = Object.keys(FEEDBACK_POOLS) as FeedbackBand[];

describe("feedback phrase pools", () => {
  it("has at least 8 unique phrases per band, and none shared between bands", () => {
    const all = BANDS.flatMap((b) => FEEDBACK_POOLS[b]);
    for (const band of BANDS) expect(new Set(FEEDBACK_POOLS[band]).size).toBeGreaterThanOrEqual(8);
    expect(new Set(all).size).toBe(all.length);
  });

  it("is never numeric, comparative, or named", () => {
    const banned = /\d|\bwill\b|willpower|\bmana\b|\bmp\b|\bhp\b|percent|%|\bmore\b|\bless\b|\bworse\b|\bbetter\b|\bagain\b|\bthan\b|\bbefore\b|\blower\b|\bhigher\b|\bstill\b|strained|failing|broken|—/i;
    for (const band of BANDS) {
      for (const phrase of FEEDBACK_POOLS[band]) {
        expect(phrase, phrase).not.toMatch(banned);
        expect(containsProfanity(phrase), phrase).toBe(false);
        expect(phrase.length, phrase).toBeLessThanOrEqual(70);
        expect(phrase, phrase).toMatch(/^[A-Z].*\.$/);
      }
    }
  });

  it("draws at random and does not repeat the phrase just shown", () => {
    const seen = new Set<string>();
    let last: string | undefined;
    for (let i = 0; i < 200; i++) {
      const phrase = pickFeedback("strained", last);
      expect(phrase).not.toBe(last);
      expect(FEEDBACK_POOLS.strained).toContain(phrase);
      seen.add(phrase);
      last = phrase;
    }
    expect(seen.size).toBe(FEEDBACK_POOLS.strained.length);
  });
});
