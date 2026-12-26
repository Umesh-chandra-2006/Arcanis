// The matching rules, tested with made-up words so this public file is no guide to real ones.
import { describe, expect, it } from "vitest";
import { buildWordFilter } from "./word-filter";

const blocked = buildWordFilter({
  anywhere: ["blorfit"],
  words: { zint: ["s", "ing"], quozz: [] },
  typedAsOne: ["zqx"],
  native: ["\u091f\u094b\u092a\u0940\u0932\u093e", "\u091f\u0902\u0921\u0940\u0932 \u092a\u0940\u0932\u093e", "\u0c1f\u0c4b\u0c2a\u0c40\u0c32\u0c3e"],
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

  it("matches short forms typed as one word", () => {
    for (const text of ["zqx", "ZQX!", "a zqx day", "zqx99"]) expect(blocked(text), text).toBe(true);
    for (const text of ["zebra", "quartz", "zq garden"]) expect(blocked(text), text).toBe(false);
  });

  it("matches words in Devanagari and Telugu script", () => {
    for (const text of ["\u091f\u094b\u092a\u0940\u0932\u093e", "\u0915\u092e\u0932 \u091f\u094b\u092a\u0940\u0932\u093e\u0964", "\u091f\u0901\u0921\u0940\u0932  \u092a\u0940\u0932\u093e", "\u0c1f\u0c4b\u0c2a\u0c40\u0c32\u0c3e!"]) {
      expect(blocked(text), text).toBe(true);
    }
    for (const text of ["\u091f\u094b\u092a\u0940", "\u092a\u0940\u0932\u093e", "\u0915\u092e\u0932", "\u0c1f\u0c4b\u0c2a\u0c40"]) expect(blocked(text), text).toBe(false);
  });

  it("stays quick on long, awkward text", () => {
    const start = performance.now();
    for (const text of ["z".repeat(2000), "zi".repeat(1000), "z ".repeat(1000), "*".repeat(2000), "blorfi".repeat(330)]) blocked(text, { mageName: true });
    expect(performance.now() - start).toBeLessThan(500);
  });
});
