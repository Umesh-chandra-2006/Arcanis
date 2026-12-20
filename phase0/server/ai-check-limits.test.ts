// Reviews and mage names run a provider check but cost no Spark, so each player
// has a limit on them. Without it one account could loop the endpoint and use up
// the shared moderation and text quota, which pauses forging for everyone.
import { expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { appRouter } from "./routers";
import { createSpell } from "./spell-pipeline";
import { grantSpark } from "./spark";
import { getDb } from "./db";
import { p0ProviderCalls } from "../drizzle/schema";
import { AI_CHECK_LIMITS, AI_CHECK_LIMIT_MESSAGES } from "./ai-check-limits";
import { describeDb } from "./test/db";
import { createTestUser } from "./test/factories";
import type { TrpcContext } from "./_core/context";

function api(user: TrpcContext["user"]) {
  const ip = `192.0.2.${Math.floor(Math.random() * 250)}`;
  const deviceId = nanoid(32);
  return appRouter.createCaller({
    req: { headers: {}, ip },
    res: { getHeader: () => undefined, setHeader: () => {} },
    user,
    sessionId: deviceId,
    ip,
    device: { deviceId, fingerprint: null, ip },
  } as unknown as TrpcContext);
}

async function moderationCalls(userId: number): Promise<number> {
  const rows = await (await getDb())!
    .select({ id: p0ProviderCalls.id })
    .from(p0ProviderCalls)
    .where(and(eq(p0ProviderCalls.userId, userId), eq(p0ProviderCalls.surface, "moderation")));
  return rows.length;
}

async function visibleSpell(): Promise<string> {
  const owner = await createTestUser();
  await grantSpark(owner.id, 1, "admin_adjust", `aicheck:${nanoid()}`);
  const created = await createSpell(
    owner.id,
    { name: "Review Target", element: "Fire", category: "Attack", castType: "Instant", description: "a bolt of fire" },
    {
      deps: {
        text: async () => ({
          text: JSON.stringify({
            flavor_text: "Fire leaps.",
            lore_line: "Embers remember.",
            image_prompt: "a bolt of fire",
            research_complexity: 1,
            stats: { damage_min: 15, damage_max: 20, mp_cost: 12, will_cost_min: 15, will_cost_max: 16, cast_time_ms: 400 },
          }),
          provider: "fake",
          model: "m",
          inputTokens: 1,
          outputTokens: 1,
        }),
        moderate: async () => ({ verdict: "pass", reason: null, scores: {} }),
        sleep: async () => {},
      },
    }
  );
  expect(created.success).toBe(true);
  return created.spell!.id;
}

describeDb("limits on provider checks that cost no Spark", () => {
  it("stops a player's reviews at the hourly limit, before moderation runs", async () => {
    const spellId = await visibleSpell();
    const player = await createTestUser();
    const caller = api(player);
    const hourly = AI_CHECK_LIMITS.review[0].limit;
    for (let i = 0; i < hourly; i++) {
      await expect(caller.reviews.submit({ spellId, rating: 4, comment: `A fine spell, take ${i}.` })).resolves.toMatchObject({ success: true });
    }
    const before = await moderationCalls(player.id);
    expect(before).toBe(hourly);
    await expect(caller.reviews.submit({ spellId, rating: 5, comment: "One more time." })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: AI_CHECK_LIMIT_MESSAGES.review,
    });
    expect(await moderationCalls(player.id)).toBe(before);

    // The limit is per player: someone else can still review.
    await expect(api(await createTestUser()).reviews.submit({ spellId, rating: 3, comment: "Solid." })).resolves.toMatchObject({ success: true });
  });

  it("stops a player's name changes at the daily limit, before moderation runs", async () => {
    const player = await createTestUser();
    const caller = api(player);
    const daily = AI_CHECK_LIMITS.name[0].limit;
    for (let i = 0; i < daily; i++) {
      await expect(caller.profile.setName({ name: `Limit ${nanoid(6).replace(/[^A-Za-z0-9]/g, "x")}` })).resolves.toMatchObject({ nameChosen: true });
    }
    const before = await moderationCalls(player.id);
    expect(before).toBe(daily);
    await expect(caller.profile.setName({ name: `Limit ${nanoid(6).replace(/[^A-Za-z0-9]/g, "x")}` })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: AI_CHECK_LIMIT_MESSAGES.name,
    });
    // The welcome dialog's name goes through the same check.
    await expect(
      caller.profile.completeOnboarding({ name: `Limit ${nanoid(6).replace(/[^A-Za-z0-9]/g, "x")}`, password: "a-long-password", updatesOptIn: false })
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(await moderationCalls(player.id)).toBe(before);
  });

  it("refuses a taken name without using up the limit", async () => {
    const holder = await createTestUser();
    const taken = `Taken ${nanoid(6).replace(/[^A-Za-z0-9]/g, "x")}`;
    await api(holder).profile.setName({ name: taken });
    const player = await createTestUser();
    const before = await moderationCalls(player.id);
    for (let i = 0; i < AI_CHECK_LIMITS.name[0].limit + 2; i++) {
      await expect(api(player).profile.setName({ name: taken })).rejects.toMatchObject({ code: "CONFLICT" });
    }
    expect(await moderationCalls(player.id)).toBe(before);
    await expect(api(player).profile.setName({ name: `Free ${nanoid(6).replace(/[^A-Za-z0-9]/g, "x")}` })).resolves.toMatchObject({ nameChosen: true });
  });
});
