// The two things a player writes besides spells: feedback and reviews, through
// the API as the client calls them.
import { expect, it } from "vitest";
import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";
import { appRouter } from "./routers";
import { getDb } from "./db";
import { p0Feedback, p0Reviews, p0Spells, p0Users } from "../drizzle/schema";
import { describeDb } from "./test/db";
import { createTestUser } from "./test/factories";
import type { TrpcContext } from "./_core/context";

function api(user: TrpcContext["user"]) {
  const deviceId = nanoid(32);
  return appRouter.createCaller({
    req: { headers: {} },
    res: { getHeader: () => undefined, setHeader: () => {} },
    user,
    sessionId: deviceId,
    ip: null,
    device: { deviceId, fingerprint: null, ip: null },
  } as unknown as TrpcContext);
}

async function spellOf(ownerId: number, over: Partial<typeof p0Spells.$inferInsert> = {}) {
  const id = nanoid(36);
  await (await getDb())!.insert(p0Spells).values({
    id, ownerId, name: "Quiet Ember", element: "Fire", category: "Attack", castType: "Instant", tier: "Basic",
    damageMin: 10, damageMax: 20, mpCost: 10, willCostMin: 10, willCostMax: 12, castTimeMs: 400,
    flavorText: "f", loreLine: "l", imageUrl: "", generationMetadata: {}, ...over,
  });
  return id;
}

describeDb("feedback endpoint", () => {
  it("reaches the admin list, and only admins can read it", async () => {
    const player = await createTestUser();
    const message = `The forge took a while ${nanoid(8)}`;
    expect((await api(player).feedback.given()).given).toBe(false);
    await api(player).feedback.submit({ kind: "idea", rating: 4, message, source: "page" });
    expect((await api(player).feedback.given()).given).toBe(true);
    const list = await api(await createTestUser({ role: "admin" })).feedback.list();
    expect(list.find((row) => row.message === message)).toMatchObject({ userId: player.id, kind: "idea", rating: 4, source: "page" });
    await expect(api(player).feedback.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api(null).feedback.submit({ kind: "idea", message: "hello", source: "page" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("refuses an empty message and stops at ten a day", async () => {
    const player = await createTestUser();
    await expect(api(player).feedback.submit({ kind: "idea", message: "   ", source: "page" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    for (let i = 0; i < 10; i++) await api(player).feedback.submit({ kind: "idea", message: `note ${i}`, source: "page" });
    await expect(api(player).feedback.submit({ kind: "idea", message: "one more", source: "page" })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(await (await getDb())!.select().from(p0Feedback).where(eq(p0Feedback.userId, player.id))).toHaveLength(10);
  });
});

describeDb("review endpoint", () => {
  it("posts one review per player and spell; a second replaces the first", async () => {
    const spellId = await spellOf((await createTestUser()).id);
    const reader = await createTestUser();
    await api(reader).reviews.submit({ spellId, rating: 2, comment: "Not sure yet." });
    await api(reader).reviews.submit({ spellId, rating: 5, comment: "It grew on me." });
    const page = await api(null).reviews.forSpell({ spellId });
    expect(page!.summary).toEqual({ count: 1, average: expect.anything() });
    expect(Number(page!.summary.average)).toBe(5);
    expect(page!.reviews).toMatchObject([{ comment: "It grew on me.", authorUsername: reader.username }]);
  });

  it("refuses a visitor, a banned player and a spell that was taken down", async () => {
    const db = (await getDb())!;
    const owner = await createTestUser();
    const spellId = await spellOf(owner.id);
    await expect(api(null).reviews.submit({ spellId, rating: 5, comment: "Nice." })).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    const banned = await createTestUser();
    await db.update(p0Users).set({ bannedAt: new Date() }).where(eq(p0Users.id, banned.id));
    await expect(api({ ...banned, bannedAt: new Date() }).reviews.submit({ spellId, rating: 5, comment: "Nice." })).rejects.toMatchObject({ code: "FORBIDDEN" });

    const gone = await spellOf(owner.id, { isPublic: false, removedAt: new Date() });
    await expect(api(await createTestUser()).reviews.submit({ spellId: gone, rating: 5, comment: "Nice." })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await db.select().from(p0Reviews).where(eq(p0Reviews.spellId, gone))).toHaveLength(0);
  });

  it("keeps an abusive review off the page", async () => {
    const spellId = await spellOf((await createTestUser()).id);
    await expect(api(await createTestUser()).reviews.submit({ spellId, rating: 1, comment: "what a stupid bitch" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await api(null).reviews.forSpell({ spellId }))!.reviews).toEqual([]);
  });
});
