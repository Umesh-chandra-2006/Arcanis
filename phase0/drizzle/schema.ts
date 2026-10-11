import {
  int,
  double,
  varchar,
  timestamp,
  mysqlEnum,
  json,
  index,
  boolean,
  uniqueIndex,
  mysqlTable,
  text,
} from "drizzle-orm/mysql-core";
import { sql } from "drizzle-orm";
import { CAST_TYPES, CATEGORIES, ELEMENTS, TIERS } from "../shared/taxonomy";
import { FEEDBACK_KINDS } from "../shared/constants";

export const p0Users = mysqlTable(
  "p0_users",
  {
    id: int("id").autoincrement().primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    username: varchar("username", { length: 64 }).notNull(),
    emailVerified: boolean("email_verified").notNull().default(true),
    role: mysqlEnum("role", ["user", "admin"]).notNull().default("user"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastSignedInAt: timestamp("last_signed_in_at"),
    /** User-caused moderation rejections (Build Plan 13). */
    abuseStrikes: int("abuse_strikes").notNull().default(0),
    restrictedUntil: timestamp("restricted_until"),
    bannedAt: timestamp("banned_at"),
    /** Carried on share links as ?ref= (task A10). */
    referralCode: varchar("referral_code", { length: 16 }),
    /** False until the player picks a mage name (asked when first needed, Master Doc 18.2). */
    nameChosen: boolean("name_chosen").notNull().default(false),
    /** Optional password (v7.4): lets returning players sign in without an email. */
    passwordHash: varchar("password_hash", { length: 255 }),
    /** Opted in to Arcanis update emails. */
    updatesOptIn: boolean("updates_opt_in").notNull().default(false),
    /** Set when the one-step welcome was completed or skipped. */
    onboardedAt: timestamp("onboarded_at"),
    /** When they confirmed being 18 or older and accepted the terms and privacy policy, at sign-up. Null for accounts from before this was asked. */
    termsAcceptedAt: timestamp("terms_accepted_at"),
    /** Set when the player asked for deletion; the account goes on this date (server/account-deletion.ts). */
    deletionScheduledFor: timestamp("deletion_scheduled_for"),
    /** The last deletion notice sent, as days before: 30, 15 or 7. */
    deletionLastNoticeDays: int("deletion_last_notice_days"),
  },
  (table) => ({
    emailIdx: uniqueIndex("p0_users_email_idx").on(table.email),
    usernameIdx: uniqueIndex("p0_users_username_idx").on(table.username),
    referralIdx: uniqueIndex("p0_users_referral_code_idx").on(table.referralCode),
  })
);

export const p0Spells = mysqlTable(
  "p0_spells",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("owner_id").notNull(),
    name: varchar("name", { length: 64 }).notNull(),
    element: mysqlEnum("element", ELEMENTS).notNull(),
    category: mysqlEnum("category", CATEGORIES).notNull(),
    secondaryCategory: mysqlEnum("secondary_category", CATEGORIES),
    castType: mysqlEnum("cast_type", CAST_TYPES).notNull().default("Instant"),
    tier: mysqlEnum("tier", TIERS).notNull().default("Basic"),
    damageMin: int("damage_min").notNull(),
    damageMax: int("damage_max").notNull(),
    mpCost: int("mp_cost").notNull(),
    willCostMin: int("will_cost_min").notNull(),
    willCostMax: int("will_cost_max").notNull(),
    castTimeMs: int("cast_time_ms").notNull(),
    scalingFactor: double("scaling_factor"),
    mpModifier: double("mp_modifier"),
    interruptionThreshold: int("interruption_threshold"),
    maintenanceCostPerTurn: int("maintenance_cost_per_turn"),
    drainRatio: double("drain_ratio"),
    flavorText: text("flavor_text").notNull(),
    loreLine: text("lore_line").notNull(),
    imageUrl: text("image_url").notNull(),
    /** Portrait card crop and 1200x630 Open Graph composition (Build Plan 7.6). */
    cardImageUrl: text("card_image_url"),
    ogImageUrl: text("og_image_url"),
    dominantColor: varchar("dominant_color", { length: 7 }),
    imagePrompt: text("image_prompt"),
    imageAttempts: int("image_attempts").notNull().default(0),
    /**
     * How grand the described concept is, judged at creation. Display only: it
     * never changes stats or tier (tier comes from the request, never the model).
     */
    potentialTier: mysqlEnum("potential_tier", TIERS),
    researchComplexity: int("research_complexity").notNull().default(1),
    /** "Researching" is simply now < research_ready_at (Build Plan 7.5). */
    researchReadyAt: timestamp("research_ready_at").notNull().defaultNow(),
    verificationTrace: json("verification_trace"),
    isPublic: boolean("is_public").notNull().default(true),
    removedAt: timestamp("removed_at"),
    shareCount: int("share_count").notNull().default(0),
    generationMetadata: json("generation_metadata").notNull(),
    isPlatformSpell: boolean("is_platform_spell").notNull().default(false),
    /** The spell this one was mended from (Master Doc 6.7). The original is never edited. */
    refinedFromId: varchar("refined_from_id", { length: 36 }),
    /**
     * Set when the owner agrees to show the spell in the Codex (Master Doc 23,
     * v7.7); null means it is not in the Codex. For a spell still in research it
     * is the moment research completes, so it never appears sealed.
     */
    codexSharedAt: timestamp("codex_shared_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    ownerIdx: index("p0_spells_owner_idx").on(table.ownerId),
    createdAtIdx: index("p0_spells_created_at_idx").on(table.createdAt),
    codexIdx: index("p0_spells_codex_idx").on(table.codexSharedAt),
  })
);

// Append-only Spark ledger (Build Plan 6). Balance = sum of amounts whose status
// is not "reversed". Amounts never change; only status moves
// pending -> committed or pending -> reversed. Written only by server/spark.ts.
export const SPARK_ENTRY_TYPES = [
  "grant_signup",
  "grant_referral_inviter",
  "grant_referral_invitee",
  "grant_weekly_allowance",
  "spend_creation",
  "refund_creation",
  "admin_adjust",
  "migration_opening_balance",
] as const;

export const p0SparkLedger = mysqlTable(
  "p0_spark_ledger",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id").notNull(),
    amount: int("amount").notNull(),
    type: mysqlEnum("type", SPARK_ENTRY_TYPES).notNull(),
    status: mysqlEnum("status", ["pending", "committed", "reversed"]).notNull(),
    refId: varchar("ref_id", { length: 64 }),
    /** Unique key that makes grants and refunds idempotent (e.g. "weekly:12:2026-10-05"). */
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    note: varchar("note", { length: 255 }),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: timestamp("updated_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => ({
    userIdx: index("p0_spark_ledger_user_idx").on(table.userId),
    idempotencyIdx: uniqueIndex("p0_spark_ledger_idem_idx").on(table.idempotencyKey),
  })
);

// Refinement Stones (Master Doc 22.1, v7.6): the same append-only rules as the
// Spark ledger, in a ledger of its own. A stone is minted only by a creation
// whose Spark committed. Written only by server/stones.ts.
export const STONE_ENTRY_TYPES = ["grant_creation", "spend_mend", "admin_adjust"] as const;

export const p0StoneLedger = mysqlTable(
  "p0_stone_ledger",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id").notNull(),
    amount: int("amount").notNull(),
    type: mysqlEnum("type", STONE_ENTRY_TYPES).notNull(),
    status: mysqlEnum("status", ["pending", "committed", "reversed"]).notNull(),
    refId: varchar("ref_id", { length: 64 }),
    /** Unique key that makes grants idempotent (e.g. "forge:<spell id>"). */
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    note: varchar("note", { length: 255 }),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: timestamp("updated_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => ({
    userIdx: index("p0_stone_ledger_user_idx").on(table.userId),
    idempotencyIdx: uniqueIndex("p0_stone_ledger_idem_idx").on(table.idempotencyKey),
  })
);

// Devices that already received a signup grant (F7: once per device).
export const p0DeviceGrants = mysqlTable(
  "p0_device_grants",
  {
    deviceKey: varchar("device_key", { length: 128 }).primaryKey(),
    userId: int("user_id").notNull(),
    ipPrefix: varchar("ip_prefix", { length: 64 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    ipIdx: index("p0_device_grants_ip_idx").on(table.ipPrefix),
  })
);

export const p0Reviews = mysqlTable(
  "p0_reviews",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    spellId: varchar("spell_id", { length: 36 }).notNull(),
    userId: int("user_id").notNull(),
    rating: int("rating").notNull(),
    comment: text("comment").notNull(),
    status: mysqlEnum("status", ["visible", "removed"]).notNull().default("visible"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => ({
    spellIdx: index("p0_reviews_spell_idx").on(table.spellId),
    userSpellIdx: uniqueIndex("p0_reviews_user_spell_idx").on(table.userId, table.spellId),
  })
);

export const p0AnalyticsEvents = mysqlTable(
  "p0_analytics_events",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    userId: int("user_id"),
    sessionId: varchar("session_id", { length: 64 }),
    metadata: json("metadata").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    typeIdx: index("p0_analytics_type_idx").on(table.eventType),
    createdAtIdx: index("p0_analytics_created_at_idx").on(table.createdAt),
  })
);

// Every external provider call (Build Plan 7.7). Written only by
// server/providers/telemetry.ts.
export const p0ProviderCalls = mysqlTable(
  "p0_provider_calls",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    surface: varchar("surface", { length: 32 }).notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    model: varchar("model", { length: 128 }).notNull(),
    units: json("units").notNull(),
    latencyMs: int("latency_ms").notNull(),
    costEstimateUsd: double("cost_estimate_usd").notNull().default(0),
    outcome: varchar("outcome", { length: 24 }).notNull(),
    errorMessage: varchar("error_message", { length: 500 }),
    userId: int("user_id"),
    runId: varchar("run_id", { length: 36 }),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => ({
    createdAtIdx: index("p0_provider_calls_created_at_idx").on(table.createdAt),
    runIdx: index("p0_provider_calls_run_idx").on(table.runId),
  })
);

// Daily spend circuit breaker state, one row per UTC day (Build Plan 7.7).
export const p0BreakerDays = mysqlTable("p0_breaker_days", {
  day: varchar("day", { length: 10 }).primaryKey(), // YYYY-MM-DD (UTC)
  trippedReason: varchar("tripped_reason", { length: 64 }),
  trippedAt: timestamp("tripped_at"),
  resetAt: timestamp("reset_at"),
  spendLimitOverrideUsd: double("spend_limit_override_usd"),
  creationLimitOverride: int("creation_limit_override"),
  alertedAt: timestamp("alerted_at"),
});

// Sign-in by link or 6-digit code, one row per email sent (Build Plan 5, task A5).
// Only hashes are stored; consuming the link or the code consumes both.
export const p0LoginTokens = mysqlTable(
  "p0_login_tokens",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    linkHash: varchar("link_hash", { length: 64 }).notNull(),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    attempts: int("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at").notNull(),
    consumedAt: timestamp("consumed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    /** What a sign-up form sent with this request (shared/validation.ts SignupContext); it travels with the emailed link too. */
    signupContext: json("signup_context"),
  },
  (table) => ({
    linkIdx: uniqueIndex("p0_login_tokens_link_idx").on(table.linkHash),
    emailIdx: index("p0_login_tokens_email_idx").on(table.email, table.createdAt),
  })
);

// Server-side sessions behind an httpOnly cookie; revocable.
export const p0Sessions = mysqlTable(
  "p0_sessions",
  {
    tokenHash: varchar("token_hash", { length: 64 }).primaryKey(),
    userId: int("user_id").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
    /** How the session was opened. A fresh code or link session may set a new password without the old one (v7.5). */
    method: mysqlEnum("method", ["code", "link", "password"]).notNull().default("password"),
  },
  (table) => ({
    userIdx: index("p0_sessions_user_idx").on(table.userId),
  })
);

// Fixed-window counters that survive a restart (auth and abuse limits).
export const p0RateLimits = mysqlTable("p0_rate_limits", {
  bucket: varchar("bucket", { length: 191 }).primaryKey(), // key + window start
  count: int("count").notNull().default(0),
  expiresAt: timestamp("expires_at").notNull(),
});

// One row per creation attempt (Build Plan 9 generation_runs).
export const p0GenerationRuns = mysqlTable(
  "p0_generation_runs",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id").notNull(),
    /** A mend is a generation too, but never a creation in any metric (Phase Plan 5). */
    kind: mysqlEnum("kind", ["creation", "mend"]).notNull().default("creation"),
    spellId: varchar("spell_id", { length: 36 }),
    attempts: int("attempts").notNull().default(0),
    layer2aClamped: boolean("layer_2a_clamped").notNull().default(false),
    layer2aFallback: boolean("layer_2a_fallback").notNull().default(false),
    layer2bFlagged: boolean("layer_2b_flagged").notNull().default(false),
    layer2cFired: boolean("layer_2c_fired").notNull().default(false),
    outcome: varchar("outcome", { length: 24 }).notNull().default("running"),
    failureReason: varchar("failure_reason", { length: 64 }),
    totalCostUsd: double("total_cost_usd").notNull().default(0),
    trace: json("trace"),
    createdAt: timestamp("created_at", { fsp: 3 }).notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    finishedAt: timestamp("finished_at", { fsp: 3 }),
  },
  (table) => ({
    userIdx: index("p0_generation_runs_user_idx").on(table.userId),
    createdAtIdx: index("p0_generation_runs_created_at_idx").on(table.createdAt),
  })
);

// Non-passing moderation verdicts, player reports, and their resolution (admin queue).
export const p0ModerationEvents = mysqlTable(
  "p0_moderation_events",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id"),
    surface: varchar("surface", { length: 32 }).notNull(), // spell_input | spell_text | spell_image | review | report
    contentType: varchar("content_type", { length: 16 }).notNull(), // text | image
    targetType: varchar("target_type", { length: 16 }), // spell | review
    targetId: varchar("target_id", { length: 36 }),
    verdict: varchar("verdict", { length: 16 }).notNull(), // borderline | reject | report
    reason: varchar("reason", { length: 64 }),
    scores: json("scores"),
    excerpt: text("excerpt"),
    escalatedTo2c: boolean("escalated_to_2c").notNull().default(false),
    layer2cResult: varchar("layer_2c_result", { length: 32 }),
    runId: varchar("run_id", { length: 36 }),
    status: varchar("status", { length: 16 }).notNull().default("open"), // open | resolved
    resolution: varchar("resolution", { length: 16 }), // approved | removed | struck | banned
    reviewedByHuman: boolean("reviewed_by_human").notNull().default(false),
    reviewedBy: int("reviewed_by"),
    reviewedAt: timestamp("reviewed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    statusIdx: index("p0_moderation_events_status_idx").on(table.status, table.createdAt),
    targetIdx: index("p0_moderation_events_target_idx").on(table.targetType, table.targetId),
  })
);

// Referral attribution (Master Doc 23.3, Build Plan 9). One row per invitee.
export const p0Referrals = mysqlTable(
  "p0_referrals",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    inviterId: int("inviter_id").notNull(),
    inviteeId: int("invitee_id").notNull(),
    status: mysqlEnum("status", ["pending", "paid", "rejected"]).notNull().default("pending"),
    reason: varchar("reason", { length: 32 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    paidAt: timestamp("paid_at"),
  },
  (table) => ({
    inviteeIdx: uniqueIndex("p0_referrals_invitee_idx").on(table.inviteeId),
    inviterIdx: index("p0_referrals_inviter_idx").on(table.inviterId),
  })
);

// Fake-door waitlist (Build Plan 9). Intent clicks are analytics events.
export const p0SparkWaitlist = mysqlTable("p0_spark_waitlist", {
  userId: int("user_id").primaryKey(),
  packClicked: varchar("pack_clicked", { length: 16 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Creations accepted while the daily breaker is closed (Master Doc 25, v7.5).
// No Spark is reserved here: the queued request goes through the normal
// pipeline (and its Spark path) when the forge reopens.
export const p0ForgeQueue = mysqlTable(
  "p0_forge_queue",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id").notNull(),
    input: json("input").notNull(), // the validated creation form
    status: mysqlEnum("status", ["queued", "forging", "forged", "failed", "cancelled"]).notNull().default("queued"),
    attempts: int("attempts").notNull().default(0),
    spellId: varchar("spell_id", { length: 36 }),
    failureCode: varchar("failure_code", { length: 32 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    startedAt: timestamp("started_at"),
    finishedAt: timestamp("finished_at"),
    /** Set when the player has been shown the outcome. */
    seenAt: timestamp("seen_at"),
  },
  (table) => ({
    statusIdx: index("p0_forge_queue_status_idx").on(table.status, table.createdAt),
    userIdx: index("p0_forge_queue_user_idx").on(table.userId, table.status),
  })
);

// Codex votes (Master Doc 23, v7.7): one row per player per spell, +1 or -1.
// Withdrawing a vote deletes the row.
export const p0SpellVotes = mysqlTable(
  "p0_spell_votes",
  {
    spellId: varchar("spell_id", { length: 36 }).notNull(),
    userId: int("user_id").notNull(),
    value: int("value").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => ({
    userSpellIdx: uniqueIndex("p0_spell_votes_user_spell_idx").on(table.userId, table.spellId),
    spellIdx: index("p0_spell_votes_spell_idx").on(table.spellId),
  })
);

// Player feedback (v7.7): the feedback page and the prompt after a first spell.
// Read only by admins.
export const p0Feedback = mysqlTable(
  "p0_feedback",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id").notNull(),
    kind: mysqlEnum("kind", FEEDBACK_KINDS).notNull().default("other"),
    rating: int("rating"),
    message: text("message").notNull(),
    /** Where it was given: "page" or "first_spell". */
    source: varchar("source", { length: 24 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    createdIdx: index("p0_feedback_created_idx").on(table.createdAt),
  })
);

// ---- Phase 1b battles (Build Plan 8, 9) ----

/** The player's current deck and avatar. A profile snapshot is cut from it on every save. */
export const p0Decks = mysqlTable("p0_decks", {
  userId: int("user_id").primaryKey(),
  spellIds: json("spell_ids").$type<string[]>().notNull(),
  avatar: varchar("avatar", { length: 24 }).notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * A stored opponent (Build Plan 8.5): the deck as it was, with full spell
 * stats, so a battle against it is reproducible after the owner edits the deck.
 */
export const p0ProfileSnapshots = mysqlTable(
  "p0_profile_snapshots",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id").notNull(),
    deck: json("deck").notNull(),
    avatar: varchar("avatar", { length: 24 }).notNull(),
    strengthBand: int("strength_band").notNull(),
    aggression: double("aggression").notNull().default(0.5),
    riskTolerance: double("risk_tolerance").notNull().default(0.5),
    resourceDiscipline: double("resource_discipline").notNull().default(0.5),
    /** Finished battles behind the vector; also bands fresh decks away from veterans. */
    sampleSize: int("sample_size").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    poolIdx: index("p0_profile_snapshots_pool_idx").on(table.isActive, table.strengthBand),
    userIdx: index("p0_profile_snapshots_user_idx").on(table.userId, table.isActive),
  })
);

/**
 * One battle. `session` is the live server-side state while it runs (it holds
 * Will numbers and never leaves the server); `version` guards concurrent turns.
 */
export const p0Battles = mysqlTable(
  "p0_battles",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    humanId: int("human_id").notNull(),
    humanSnapshotId: varchar("human_snapshot_id", { length: 36 }),
    opponentSnapshotId: varchar("opponent_snapshot_id", { length: 36 }),
    opponentUserId: int("opponent_user_id"),
    opponentType: mysqlEnum("opponent_type", ["profile", "system_bot"]).notNull(),
    mode: mysqlEnum("mode", ["brawl", "training"]).notNull().default("brawl"),
    terrain: varchar("terrain", { length: 32 }).notNull(),
    seed: int("seed").notNull(),
    status: mysqlEnum("status", ["active", "finished"]).notNull().default("active"),
    winner: mysqlEnum("winner", ["human", "opponent", "draw"]),
    session: json("session").notNull(),
    version: int("version").notNull().default(0),
    turnsPlayed: int("turns_played").notNull().default(0),
    /** Compact turn log for replay, and the Will-band events for tuning the feedback strings. */
    turnLog: json("turn_log"),
    willBandEvents: json("will_band_events"),
    /** The human's casts (category, cast type, MP share): the source of the playstyle vector. */
    humanCasts: json("human_casts"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    endedAt: timestamp("ended_at"),
  },
  (table) => ({
    humanIdx: index("p0_battles_human_idx").on(table.humanId, table.createdAt),
    opponentIdx: index("p0_battles_opponent_idx").on(table.opponentUserId, table.createdAt),
  })
);

/** Server-scored minigame results (Build Plan 8.4). Feeds piloted accuracy (8.5). */
export const p0MinigameResults = mysqlTable(
  "p0_minigame_results",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("user_id").notNull(),
    elementGroup: varchar("element_group", { length: 16 }).notNull(),
    accuracy: double("accuracy").notNull(),
    battleId: varchar("battle_id", { length: 36 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    userIdx: index("p0_minigame_results_user_idx").on(table.userId, table.elementGroup, table.createdAt),
    groupIdx: index("p0_minigame_results_group_idx").on(table.elementGroup, table.createdAt),
  })
);

/** In-app inbox (Build Plan 8.5): "profile_defeated" and whatever follows. */
export const p0Notifications = mysqlTable(
  "p0_notifications",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("user_id").notNull(),
    kind: varchar("kind", { length: 32 }).notNull(),
    payload: json("payload").notNull(),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    userIdx: index("p0_notifications_user_idx").on(table.userId, table.createdAt),
  })
);

export type Phase0User = typeof p0Users.$inferSelect;
export type Phase0ForgeQueueEntry = typeof p0ForgeQueue.$inferSelect;
export type Phase0Spell = typeof p0Spells.$inferSelect;
export type Phase0SparkLedgerEntry = typeof p0SparkLedger.$inferSelect;
export type Phase0StoneLedgerEntry = typeof p0StoneLedger.$inferSelect;
export type Phase0AnalyticsEvent = typeof p0AnalyticsEvents.$inferSelect;
export type Phase0Review = typeof p0Reviews.$inferSelect;
export type Phase0ProviderCall = typeof p0ProviderCalls.$inferSelect;
export type Phase0BreakerDay = typeof p0BreakerDays.$inferSelect;
export type Phase0GenerationRun = typeof p0GenerationRuns.$inferSelect;
export type Phase0ModerationEvent = typeof p0ModerationEvents.$inferSelect;
export type Phase0Battle = typeof p0Battles.$inferSelect;
export type Phase0ProfileSnapshot = typeof p0ProfileSnapshots.$inferSelect;
export type Phase0Notification = typeof p0Notifications.$inferSelect;
