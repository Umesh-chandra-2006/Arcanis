import { describe, expect, it } from "vitest";
import { cleanLine, cleanText, containsLink, hasVisibleText } from "./clean-text";
import { LLMSpellIdentitySchema, SpellCreationInputSchema } from "./validation";

const base = { element: "Fire", category: "Attack", description: "A bolt of fire." };
const nameOf = (name: string) => SpellCreationInputSchema.safeParse({ ...base, name });

describe("clean text", () => {
  it("keeps real writing exactly as it is", () => {
    for (const text of ["Ember Lance", "St. Elmo's Fire", "\u0c05\u0c17\u0c4d\u0c28\u0c3f \u0c2c\u0c3e\u0c23\u0c02", "\u0935\u091c\u094d\u0930", "\u{1f469}\u200d\u{1f52c}", "\u2764\ufe0f", "L\u00e1grima", "\u706b\u7130"]) {
      expect(cleanLine(text)).toBe(text);
    }
  });

  it("takes out what cannot be seen, flips the line or breaks XML", () => {
    expect(cleanLine("Ember\u200bLance")).toBe("EmberLance");
    expect(cleanLine("Fire\u202eecnaL")).toBe("FireecnaL");
    expect(cleanLine("Bell\u0007\u0000\u001b[31m")).toBe("Bell[31m");
    expect(cleanLine("Half\ud83d")).toBe("Half");
    expect(cleanLine("Two\nElement:\tChaos")).toBe("Two Element: Chaos");
  });

  it("keeps line breaks in a description, and nothing stranger", () => {
    expect(cleanText("one\r\ntwo\u2028three")).toBe("one\ntwo\nthree");
  });

  it("holds stacked marks to four", () => {
    expect(cleanLine("Z" + "\u0316".repeat(30))).toBe("Z" + "\u0316".repeat(4));
  });

  it("knows a blank name", () => {
    for (const blank of ["\u200b", "\u3164", "\u2800", "\u00ad\u00ad", "\ufeff", "\u200d", "\ufe0f", "\u0301"]) expect(hasVisibleText(blank)).toBe(false);
    for (const name of ["A", "?", "\u{1f525}", "\u0c05", "0"]) expect(hasVisibleText(name)).toBe(true);
  });

  it("knows a link from an honest full stop", () => {
    for (const link of ["https://evil.example/x", "www.example.com", "Visit example.com today", "discord.gg/example", "t.me/example", "bit.ly/3x", "me@example.com"]) expect(containsLink(link)).toBe(true);
    for (const name of ["St. Elmo's Fire", "Mr.Freeze.Frame", "No. 9", "Wait... What", "1.5 Suns", "The End.Of Days"]) expect(containsLink(name)).toBe(false);
  });
});

describe("spell names", () => {
  it("refuses a name that shows as nothing, and one that is an address", () => {
    expect(nameOf("\u200b\u200b").success).toBe(false);
    expect(nameOf("FREE SPARK at sparkz.example").success).toBe(false);
  });

  it("stores the cleaned name", () => {
    const parsed = nameOf("  Ember\u200b   Lance ");
    expect(parsed.success && parsed.data.name).toBe("Ember Lance");
  });

  it("still accepts plain model output", () => {
    expect(LLMSpellIdentitySchema.safeParse({ flavor_text: "a", lore_line: "b", image_prompt: "c", stats: {} }).success).toBe(true);
  });
});
