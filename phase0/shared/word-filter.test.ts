// The matching rules, tested with made-up words so this public file is no guide to real ones.
import { describe, expect, it } from "vitest";
import { buildWordFilter } from "./word-filter";

const blocked = buildWordFilter({
  anywhere: ["blorfit"],
  words: { zint: ["s", "ing"], quozz: [] },
  insideNames: ["zint"],
  allowed: [/\bzint garden\b/g],
});

describe("word filter", () => {
  it("matches whole words with their listed endings, and leaves other words alone", () => {
    for (const text of ["zint", "A ZINT!", "two zints", "zinting", "quozz."]) expect(blocked(text), text).toBe(true);
    for (const text of ["mint", "zenith", "blossom", "quartz", "A quiet garden"]) expect(blocked(text), text).toBe(false);
  });

  it("finds an anywhere word inside a longer one", () => {
    for (const text of ["superblorfitly", "SuperBlorfit", "superbl0rfit"]) expect(blocked(text), text).toBe(true);
  });

  it("sees through signs, stretching, accents, look-alikes and filler", () => {
    for (const text of ["z1nt", "z*nt", "z**t", "ziiint", "z\u00ednt", "z\u0456nt", "\uff5a\uff49\uff4e\uff54", "z i n t", "z.i.n.t", "z_i_n_t", "zi-nt", "zi\u200cnt"]) expect(blocked(text), text).toBe(true);
  });

  it("lets listed honest phrases through, but not a second use beside them", () => {
    expect(blocked("The Zint Garden")).toBe(false);
    expect(blocked("The Zint Garden, zint")).toBe(true);
  });

  it("looks inside joined words in mage names", () => {
    for (const name of ["BigZint", "bigzint99", "xXZintXx"]) {
      expect(blocked(name, { mageName: true }), name).toBe(true);
    }
    expect(blocked("BigMint99", { mageName: true })).toBe(false);
  });

  it("stays quick on long, awkward text", () => {
    const start = performance.now();
    for (const text of ["z".repeat(2000), "zi".repeat(1000), "z ".repeat(1000), "*".repeat(2000), "blorfi".repeat(330)]) blocked(text, { mageName: true });
    expect(performance.now() - start).toBeLessThan(500);
  });
});
