// Regressions from the December 2026 launch audit. Each test failed before its fix.
import { describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import sharp from "sharp";
import { describeDb } from "./test/db";
import { createTestUser } from "./test/factories";
import { requireDb } from "./db";
import { p0GenerationRuns, p0RateLimits, p0SparkLedger } from "../drizzle/schema";
import { createSpell, type PipelineDeps } from "./spell-pipeline";
import { FAILED_FORGES } from "./failed-forges";
import { getSparkBalance, grantSpark, reserveSpark, STALE_RESERVATION_MS } from "./spark";
import { hitRateLimit } from "./db-rate-limit";
import { appRouter } from "./routers";
import { fitName, ogVariant } from "./spell-images";
import { discordText } from "../shared/share-links";

const input = { name: "Ember Lance", element: "Fire", category: "Attack", description: "A bolt of fire." };
const good = {
  flavor_text: "A seam of light opens.", lore_line: "Some doors open once.", image_prompt: "light", research_complexity: 3,
  stats: { damage_min: 16, damage_max: 22, mp_cost: 12, will_cost_min: 15, will_cost_max: 16, cast_time_ms: 450 },
};
function deps(answer: string | (() => Promise<never>)): Partial<PipelineDeps> & { text: ReturnType<typeof vi.fn> } {
  return {
    text: vi.fn(async () => (typeof answer === "string" ? { text: answer, provider: "fake", model: "fake", inputTokens: 1, outputTokens: 1 } : answer())) as any,
    moderate: vi.fn(async () => ({ verdict: "pass" as const, reason: null, scores: {} })),
    sleep: async () => {},
  };
}

describeDb("free quota cannot be burned with designs written to fail", () => {
  it("stops calling the model after a few failed forges in an hour, and takes no Spark", async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 5, "admin_adjust", `audit:${user.id}`);
    for (let i = 0; i < FAILED_FORGES.limit; i++) {
      expect((await createSpell(user.id, input, { deps: deps("Here is a poem instead.") })).code).toBe("generation_failed");
    }
    const after = deps(JSON.stringify(good));
    const refused = await createSpell(user.id, input, { deps: after });
    expect(refused.code).toBe("too_many_failures");
    expect(after.text).not.toHaveBeenCalled();
    expect((await getSparkBalance(user.id)).balance).toBe(5);
  });

  it("never counts our own outages against the player", async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 5, "admin_adjust", `audit:${user.id}`);
    for (let i = 0; i < FAILED_FORGES.limit + 1; i++) {
      await createSpell(user.id, input, { deps: deps(async () => { throw new Error("provider down"); }) });
    }
    expect((await createSpell(user.id, input, { deps: deps(JSON.stringify(good)) })).success).toBe(true);
  });
});

describeDb("Spark held by a forge that a restart cut off", () => {
  it("comes back on the next balance read, because the Lab closes its button at zero", async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 1, "admin_adjust", `audit:${user.id}`);
    await reserveSpark(user.id, nanoid());
    expect((await getSparkBalance(user.id)).balance).toBe(0);
    await requireDb()
      .update(p0SparkLedger)
      .set({ createdAt: new Date(Date.now() - STALE_RESERVATION_MS - 60_000) })
      .where(and(eq(p0SparkLedger.userId, user.id), eq(p0SparkLedger.status, "pending")));
    expect((await getSparkBalance(user.id)).balance).toBe(1);
  });
});

describeDb("one press, one spell", () => {
  const press = () => `press-${nanoid(20)}`.replace(/[^A-Za-z0-9_-]/g, "x");

  it("answers a request that arrives again with the first spell, and one Spark", async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 3, "admin_adjust", `audit:${user.id}`);
    const requestId = press();
    const d = deps(JSON.stringify(good));
    const first = await createSpell(user.id, input, { deps: d, requestId });
    const again = await createSpell(user.id, input, { deps: d, requestId });
    expect(again.spell?.id).toBe(first.spell?.id);
    expect(d.text).toHaveBeenCalledTimes(1);
    expect((await getSparkBalance(user.id)).balance).toBe(2);
    // The next press is a new spell.
    const next = await createSpell(user.id, input, { deps: d, requestId: press() });
    expect(next.spell?.id).not.toBe(first.spell?.id);
  });

  it("holds when five copies arrive at once", async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 5, "admin_adjust", `audit:${user.id}`);
    const requestId = press();
    const text = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { text: JSON.stringify(good), provider: "fake", model: "fake", inputTokens: 1, outputTokens: 1 };
    });
    const d = { ...deps(""), text: text as any, sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.min(ms, 50))) };
    const results = await Promise.all(Array.from({ length: 5 }, () => createSpell(user.id, input, { deps: d, requestId })));
    expect(new Set(results.map((r) => r.spell?.id)).size).toBe(1);
    expect(results.every((r) => r.success)).toBe(true);
    expect(text).toHaveBeenCalledTimes(1);
    expect((await getSparkBalance(user.id)).balance).toBe(4);
  });

  it("never lets one player reach another's spell with the same id", async () => {
    const [a, b] = [await createTestUser(), await createTestUser()];
    for (const u of [a, b]) await grantSpark(u.id, 1, "admin_adjust", `audit:${u.id}`);
    const requestId = press();
    const mine = await createSpell(a.id, input, { deps: deps(JSON.stringify(good)), requestId });
    const theirs = await createSpell(b.id, input, { deps: deps(JSON.stringify(good)), requestId });
    expect(theirs.spell?.ownerId).toBe(b.id);
    expect(theirs.spell?.id).not.toBe(mine.spell?.id);
  });

  it("leaves no run behind when there was no Spark", async () => {
    const user = await createTestUser();
    const requestId = press();
    expect((await createSpell(user.id, input, { deps: deps(JSON.stringify(good)), requestId })).code).toBe("no_spark");
    expect(await requireDb().select().from(p0GenerationRuns).where(eq(p0GenerationRuns.userId, user.id))).toHaveLength(0);
    await grantSpark(user.id, 1, "admin_adjust", `audit:${user.id}`);
    expect((await createSpell(user.id, input, { deps: deps(JSON.stringify(good)), requestId })).success).toBe(true);
  });
});

describeDb("generated text", () => {
  it("is refused when it carries a link, and then retried", async () => {
    const user = await createTestUser();
    await grantSpark(user.id, 2, "admin_adjust", `audit:${user.id}`);
    const d = deps("");
    d.text
      .mockResolvedValueOnce({ text: JSON.stringify({ ...good, flavor_text: "Fire. Visit www.example.com now." }), provider: "f", model: "f", inputTokens: 1, outputTokens: 1 })
      .mockResolvedValueOnce({ text: JSON.stringify({ ...good, lore_line: '""' }), provider: "f", model: "f", inputTokens: 1, outputTokens: 1 })
      .mockResolvedValueOnce({ text: JSON.stringify(good), provider: "f", model: "f", inputTokens: 1, outputTokens: 1 });
    const result = await createSpell(user.id, input, { deps: d });
    expect(result.spell?.flavorText).toBe(good.flavor_text);
    expect(result.spell?.loreLine).toBe(good.lore_line);
    const [run] = await requireDb().select().from(p0GenerationRuns).where(eq(p0GenerationRuns.userId, user.id));
    expect(run.attempts).toBe(3);
  });
});

describeDb("limits", () => {
  it("keeps the time window of a very long key", async () => {
    const key = `signin:email:${"a".repeat(300)}${nanoid()}`;
    const now = Date.now();
    await hitRateLimit(key, 1, 60, now);
    expect((await hitRateLimit(key, 1, 60, now)).allowed).toBe(false);
    expect((await hitRateLimit(key, 1, 60, now + 60_000)).allowed).toBe(true);
    await requireDb().delete(p0RateLimits);
  });

  it("holds reports to a limit even when the device cookie changes every time", async () => {
    const report = (i: number) =>
      appRouter
        .createCaller({ req: { headers: {} } as any, res: { getHeader: () => undefined, setHeader: () => {} } as any, user: null, sessionId: null, ip: "203.0.113.77", device: { deviceId: `rotating-device-id-${i}`, fingerprint: null, ip: "203.0.113.77" } })
        .moderation.report({ targetType: "spell", targetId: "does-not-exist", reason: "spam" })
        .catch((e) => e.code as string);
    const answers: unknown[] = [];
    for (let i = 0; i < 31; i++) answers.push(await report(i));
    expect(answers.slice(0, 30).every((a) => a === "NOT_FOUND")).toBe(true);
    expect(answers[30]).toBe("TOO_MANY_REQUESTS");
    await requireDb().delete(p0RateLimits);
  });
});

describe("the share image", () => {
  it("keeps the whole name on the dark side, on one or two lines", () => {
    expect(fitName("Ember Lance").lines).toEqual(["Ember Lance"]);
    expect(fitName("Supercalifragilistic Emberlance Of The Seventh Sunken Citadel").lines.length).toBeLessThanOrEqual(3);
    for (const name of ["W".repeat(64), "i".repeat(64), "Supercalifragilistic Emberlance Of The Seventh Sunken Citadel", "The Quiet Between Two Thunders", "\u706b".repeat(64), "\u{1f525}".repeat(32)]) {
      const { lines, size } = fitName(name);
      expect(lines.length).toBeLessThanOrEqual(3);
      expect(size).toBeGreaterThanOrEqual(34);
      // The top line stays clear of the Arcanis mark (its baseline is at 120).
      expect(300 - (lines.length - 1) * size * 1.15 - size).toBeGreaterThan(130);
    }
  });

  it("draws an older spell whose stored name holds characters XML refuses", async () => {
    const art = new Uint8Array(await sharp({ create: { width: 64, height: 64, channels: 3, background: "#7a3fb0" } }).png().toBuffer());
    const jpeg = await ogVariant(art, { name: "Bell\u0007\u0000 <b>&", element: "Fire", accent: "#c9a24b" });
    expect((await sharp(jpeg).metadata()).width).toBe(1200);
  });
});

describe("Discord text", () => {
  it("cannot mention everyone or break the formatting", () => {
    const text = discordText("@everyone **free**", "https://arcanis.world/spell/x");
    expect(text).not.toContain("@everyone");
    expect(text).toContain("\\*\\*free");
  });
});
