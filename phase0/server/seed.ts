// Seeds the 36 platform base spells exactly as Master Doc 5.6 lists them
// (element, name, category, cast type). Three per element; they are seeded as
// that element's Basic, Advanced and Mega spell in list order (assumption
// flagged to the founder: the doc does not state the tier per row). Stats come
// from the default Power Budget profile, so they sit inside the Master Doc caps.
// Idempotent: existing rows are updated by name; older platform spells that are
// not in the list are hidden, not deleted.
//   pnpm seed
import { nanoid } from "nanoid";
import { and, eq, notInArray } from "drizzle-orm";
import { getDb } from "./db";
import { p0Users, p0Spells } from "../drizzle/schema";
import { BASE_SPELLS, baseSpellStats } from "./base-spells";

async function main() {
  const db = await getDb();
  if (!db) {
    console.error("DATABASE_URL not set; cannot seed.");
    process.exit(1);
  }

  let ownerId: number;
  const [archivist] = await db.select().from(p0Users).where(eq(p0Users.email, "archivist@arcanis.app")).limit(1);
  if (archivist) {
    ownerId = archivist.id;
  } else {
    const [inserted] = await db
      .insert(p0Users)
      .values({ email: "archivist@arcanis.app", username: "Arcanis", emailVerified: true, role: "admin", nameChosen: true })
      .$returningId();
    ownerId = inserted.id;
  }

  let created = 0;
  let updated = 0;
  for (const { element, name, category, secondary, castType, flavorText, loreLine, tier, spec, stats: a } of baseSpellStats()) {
    const fields = {
      ownerId,
      name,
      element,
      category,
      secondaryCategory: secondary,
      castType,
      tier,
      damageMin: a.damage_min,
      damageMax: a.damage_max,
      mpCost: a.mp_cost,
      willCostMin: a.will_cost_min,
      willCostMax: a.will_cost_max,
      castTimeMs: a.cast_time_ms,
      interruptionThreshold: a.interruption_threshold,
      maintenanceCostPerTurn: a.maintenance_cost_per_turn,
      drainRatio: a.drain_ratio,
      flavorText,
      loreLine,
      potentialTier: tier,
      isPlatformSpell: true,
      isPublic: true,
      removedAt: null,
    };
    const [existing] = await db.select({ id: p0Spells.id }).from(p0Spells).where(and(eq(p0Spells.name, name), eq(p0Spells.isPlatformSpell, true))).limit(1);
    if (existing) {
      await db.update(p0Spells).set(fields).where(eq(p0Spells.id, existing.id));
      updated++;
    } else {
      await db.insert(p0Spells).values({ id: nanoid(36), ...fields, imageUrl: "", generationMetadata: { source: "seed", budget: Math.round(spec.budget * 10) / 10 } });
      created++;
    }
  }

  // Earlier seeds that are not part of the Master Doc list: hide, never delete.
  const [hidden] = await db
    .update(p0Spells)
    .set({ isPublic: false, removedAt: new Date() })
    .where(and(eq(p0Spells.isPlatformSpell, true), eq(p0Spells.isPublic, true), notInArray(p0Spells.name, BASE_SPELLS.map((s) => s[1]))));

  console.log(`Base spells: ${created} created, ${updated} updated, ${(hidden as { affectedRows?: number }).affectedRows ?? 0} older seeds hidden.`);
  process.exit(0);
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
