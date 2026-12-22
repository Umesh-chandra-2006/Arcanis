# Arcanis: Phase 0 to Phase 1 Tasks

**Source:** Build Plan v2.6 Section 15, decisions of 2026-10-09 to 2026-10-11 (see `PROGRESS.md`). If this file and the Build Plan disagree, the Build Plan wins; flag the conflict.

**How to use:** work top to bottom within a track. Tick `[x]` when every acceptance check passes, and note the date and commit in the task line. Estimates are working days. Every task keeps the engineering rules in `CLAUDE.md` (Two-Step Verification and a Spark path on any AI call, auth on any spend path, Will never reaches the client, no em dashes, no secrets in git).

**Gate (founder, 2026-10-15): marketing and the Phase 1a launch come first.** Until every task in Track M below is ticked (which includes the Phase 1a launch as defined in `docs/marketing_plan.md` Section 7), do not start or continue any other work: no Track B (battles), no B10 refinement, no new features outside Track M. Fixes to bugs found on the live site are allowed. If a task elsewhere seems urgent, ask the founder first.

**Status (2026-11-03):** Deployed at `e27d913`: M5, M6, the legal pages, 18+, retention and account deletion. The founder has accepted the 18+ screen; the legal email is not needed (every existing account is the founder's own). The paste test and phone check are done. Next: release the onboarding fix the phone check led to (v7.10, not deployed), repeat sign-up and Share on a phone, then the cohort (M8; invite text in `docs/cohort_invite.md`); see `PROGRESS.md`. **Earlier status (2026-10-15):** Track A done and deployed from `track-a`, verified by the founder (A16 open item: the cohort; the merge was done in M2, 2026-10-24). Track M (marketing and launch) is the current work. Track B is parked by the gate above; B2 was done early.

---

## Track M: Marketing and the Phase 1a launch (current work)

Plan and reasoning: `docs/marketing_plan.md`. Work top to bottom; items marked (founder) need the founder's accounts or decision.

- [ ] M0 (benched by the founder until marketing is done, 2026-10-15) Close the verification loose ends: feedback reaches `/admin/feedback` (it was empty after the founder's run); the 11 old archivist seed spells deleted (founder runs `D:\Arcanis-backups\delete-old-seeds.mjs`; archivist count 36).
- [x] M1 (founder) Decide the four open questions in `docs/marketing_plan.md` Section 8: provider budget, domain, timing, first build. (2026-10-15: no card yet, limit 200 on free tiers; `arcanis.world` at Spaceship; big launch kept for battles; M5 and M6 now, M7 planned first. Main text model switched to Gemini flash-lite.)
- [x] M2 Merge `track-a` into `main` (fast-forward) after the founder's yes; switch Vercel and Render to `main`; deploy; check `/health` and CI. (2026-10-24: `main` at `193d1fc`; the founder switched Vercel and Render to `main` and redeployed both, site runs; `/health` answers `OK`; CI green on `main` at `193d1fc`.)
- [x] M3 (founder; paste test passed on all three apps, 2026-11-03) Domain: buy, point at Vercel; update `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` (Render), `VITE_PUBLIC_URL` (Vercel); redeploy; re-check share links on Discord, X and WhatsApp. **Done when:** a share link on the new domain shows the card on all three. (2026-11-01: `arcanis.world` is bought, live and the canonical address; `www` redirects to it, verified. Only the founder's paste test on the three apps is left.)
- [ ] M4 (founder) **Must happen before M10:** Gemini's terms allow only Paid Services for users in the EEA, Switzerland and the UK, and production is on the free tier. After billing is on, remove `shared/restricted-regions.ts` and the Terms line. Provider budget: capped payment method on the text provider (and fallback), check `docs/provider_quotas.md`, raise `DAILY_CREATION_LIMIT` on Render to match. **Done when:** the new limit and the monthly cap are written in `docs/provider_quotas.md`.
- [x] M5 Share buttons on the reveal (X and WhatsApp, prefilled text, share link with `?ref=`). Tests with fake providers; client build. (2026-11-03: deployed: `ShareButtons` on the reveal and in the owner's spell dialog, with WhatsApp, X, Discord, copy and the phone share sheet, every channel tracked. The buttons have not been clicked with a real session: part of the phone check.)
- [x] Legal and data (launch review, 2026-11-03, deployed at `e27d913`): privacy and terms pages, 18+ box enforced on the server and accepted by existing accounts, device id anti-abuse only, daily retention job, account deletion, region block. Open items are in `docs/launch_checklist.md` Section 6.
- [ ] M5b Launch video: v2 rendered 2026-10-24 (`D:\arcanis_launch_v2_vertical.mp4`, 60 fps, brighter motion-graphic style, end card `arcanis.world`; WhatsApp version `_whatsapp.mp4`, source `phase0/tools/launch-video/`, script `docs/launch_video_script.md`). **Done when:** the founder has listened and approved it, and the placeholders are replaced with spells forged on the live site and the final address.
- [x] M6 Channel attribution: capture UTM or a channel tag at first visit, carry it to signup, show signups per channel on `/admin/metrics`. (2026-11-03: deployed. Held in memory rather than on the device, per the legal review. Tag links as `https://arcanis.world/?utm_source=reddit&utm_campaign=launch`.)
- [ ] M7 (plan with the founder before building: theme cadence, reward, start date) Weekly forge challenge: a theme, Codex votes, a featured slot on the landing page. Prizes never Spark (founder to confirm the reward).
- [ ] M8 (founder) Adults only, no one from the EEA, Switzerland or the UK, every link tagged (2026-11-03). Invited cohort of 20 to 30 (friends, classmates, known Discord servers, a campus or fest event). Watch `/admin/metrics`, `/admin/feedback` and `pnpm cost-report --days 1` daily for a week.
- [ ] M9a Content videos 2, 3, 4, 5, 7 plus the launch video into `D:\arcanis content vids` (spells written by hand per the founder, stats from the Power Budget). 2026-10-24: all built and previewed; `2_moods` and `3_name` rendered; `4_rate`, `5_forge`, `7_elements`, `1_launch` still to render (the batch was stopped for low memory). **Done when:** all are rendered and the founder has watched and listened to each.
- [ ] M9 (founder) Content engine started: short videos, build in public on X, spell of the day. Community accounts joined and contributing before any post.
- [ ] M10 Open to the public (Phase B channels in the plan). Record the Gate 1a evaluation date (4 to 6 weeks out) in `PROGRESS.md`. Refresh the cost sheet after the first week (`pnpm cost-report --days 7 --write`, `docs/cost_sheet.md`). **This is the Phase 1a launch; the gate above lifts here.**

---

## Founder actions (closed 2026-10-10)

- [x] F1 Spend caps (2026-10-10): every provider stays on a free tier with **no payment method attached**, so the provider-side cap is $0. App side: `DAILY_SPEND_LIMIT_USD=2` on real spend (inert while everything is free) and `DAILY_CREATION_LIMIT` at about 80% of the tightest free quota, set by the A2 quota audit (placeholder 50). If a card is ever added to an account, set a $10/month hard cap with an alert at 50%.
- [x] F2 Database (2026-10-10): the owning TiDB account is not known. Keep the current cluster through the soft launch; A1 takes a logical backup and adds a recurring dump. **Migrate to a new, founder-owned DB host in Phase 1b (task B0).**
- [x] F3 Render (2026-10-10): stay on the free instance, kept awake by an external `/health` ping every 10 minutes (in A16). Replaces decision G6.
- [x] F4 Moderation (2026-10-10): OpenAI `omni-moderation` (text and image). **Still needed: an OpenAI API key in `.env` as `OPENAI_API_KEY` before A6.**
- [x] F5 Storage (2026-10-10): Cloudinary for the soft launch (keys in `.env`: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`); Cloudflare R2 in Phase 1b (B0).
- [x] F6 Gate 1a thresholds (2026-10-10): locked as written in Phase Plan v2.2 Section 5. Cost criterion measured at list price (shadow cost) because providers are on free tiers.
- [x] F7 Spark values (2026-10-10): 1 Spark per creation; signup 5; weekly allowance 3; rollover cap 10; referral 3 to the inviter only. Free-tier quotas are enforced by `DAILY_CREATION_LIMIT` (A4).
- [x] F8 Deploy env vars (2026-10-10): not audited; set fresh at the post-fix redeploy (A10, A16).
- [x] F9 Repo layout (2026-10-10): `phase0/` stays where it is; not promoted to the repo root.
- [x] F10 Doc conflicts (2026-10-10): avatar selection never shows Will; Master Doc 2.1 Will cost ranges are typical targets, 6.2 floors and caps are the hard limits.
- [x] F11 Lemon Squeezy (2026-10-10): parked until after the soft launch. Phase 2 prerequisite, Paddle fallback.

---

## Track A: Phase 0 measurement and Phase 1a soft-launch blockers

Order matters: A0 to A3 are foundations; A4 onward can overlap where noted.

### A0 Housekeeping (1)
- [x] Archive the root app on branch `archive/root-prototype`, then remove it: root `client/`, `server/`, `shared/`, `drizzle/`, root package files, Manus template leftovers (`references/`, `template.json`, root `README.md` replaced by a short one), `scratch/`, Hearth. (2026-10-10) `arcanis-ui/` is kept as the A17 design reference and deleted when A17 is done.
- [x] Remove stray logs in `phase0/` (`server.log`, `server.err.log`, `smoke-*.log`); `*.log` was already gitignored. (2026-10-10)
- [x] Add `.env.example` with key names only. (2026-10-10)
- [x] Separate test database: `arcanis_test` on the same cluster locally (`TEST_DATABASE_URL`), MySQL 8.4 container in CI; `server/test/setup-env.ts` swaps the URL and refuses production; global setup migrates it. (2026-10-10)
- [x] GitHub Actions (`.github/workflows/ci.yml`): install, type-check, test, build on every push and PR. (2026-10-10; green once pushed, not yet run)
- **Done when:** `main` contains only the canonical app plus docs; CI is green; tests cannot touch production data.

### A1 Database backup (0.5)
- [x] Before any schema work: logical dump of the current TiDB database stored outside the repo (`D:\Arcanis-backups`); restored into a scratch DB with every table's row count matching. (2026-10-10)
- [x] `pnpm db:backup` and `pnpm db:restore-check` (`phase0/scripts/`), documented in `CLAUDE.md`. (2026-10-10)
- [x] Dropped by the founder (2026-10-15): not pursued. Was: find which TiDB Cloud account owns host `gateway06.us-east-1.prod.aws.tidbcloud.com` (try each likely email at tidbcloud.com).
- **Done when:** a verified restore exists and the dump script is documented. The host move itself is B0.

### A2 Provider interfaces and cost telemetry (2)
- [x] Interfaces in `phase0/shared/providers.ts`; implementations in `phase0/server/providers/` for text (Groq, Gemini, OpenRouter), image (Cloudflare Workers AI, Hugging Face), moderation (OpenAI, local dev list), email (Brevo, Resend), storage (Cloudinary, inline dev). Selected by `SPELL_LLM_PROVIDER`/`SPELL_LLM_FALLBACK_PROVIDERS`, `SEMANTIC_CHECK_PROVIDERS`, `IMAGE_PROVIDER`, `MODERATION_PROVIDER`, `EMAIL_PROVIDER`, `STORAGE_PROVIDER`. (2026-10-10)
- [x] `p0_provider_calls` (migration 0003, applied to production after a backup); `withTelemetry` logs surface, provider, model, units, latency, cost estimate, outcome for every attempt, success or failure. A test fails if any file outside `server/providers/` calls an external API. (2026-10-10)
- [x] Live model check: `pnpm providers:check [--images]`, plus a non-blocking check at dev startup (opt-in since 2026-10-11, `MODEL_CHECK_ON_START=1`); retired IDs log `[MODEL RETIRED]`. Replaced `llama-3.1-70b-versatile` with `openai/gpt-oss-120b` (Groq), `gemini-1.5-flash` with `gemini-flash-latest` and `gemini-flash-lite-latest`, OpenRouter Llama with `google/gemma-4-31b-it:free`. (2026-10-10)
- [x] Free-tier quota audit: `docs/provider_quotas.md`. Findings: Hugging Face credits exhausted (images down); Cloudflare Workers AI added as primary image provider (needs founder keys); Brevo blocks unknown IPs; Resend has no verified domain. (2026-10-10)
- [x] Each wrapper records list-price `cost_estimate_usd` (shadow cost, `server/providers/pricing.ts`). (2026-10-10)
- **Done when:** no provider request or response shape exists outside `server/providers/`; one creation produces a full set of `provider_calls` rows. Met; the full per-creation set is exercised end to end in A15.

### A3 Spark ledger rewrite (2)
- [x] Append-only `p0_spark_ledger` (pending, committed, reversed); balance = sum of non-reversed entries; amounts never change. (2026-10-10)
- [x] Reserve in one READ COMMITTED transaction holding the user's row lock (`SELECT ... FOR UPDATE`); commit and refund are conditional updates (no double refund). Stale pending spends (over 10 minutes) are released on the next reserve. (2026-10-10)
- [x] Signup grant once per device: server-issued `arc_did` cookie, plus fingerprint and network prefix (`p0_device_grants`); weekly allowance lazily from the week after signup, capped at 10; values in `SPARK` (`shared/constants.ts`). (2026-10-10)
- [x] Migrated `p0_spark_balances` into opening ledger entries (migrations 0004 to 0006, applied to production after a backup; all 7 balances matched) and dropped the old tables. (2026-10-10)
- [x] Concurrency tests (`server/spark.test.ts`): 8 parallel creates against a balance of 2 succeed exactly twice; 6 parallel refunds refund once. (2026-10-10)
- **Done when:** the double-spend race in `phase0/server/spark.ts` is gone and tests prove it. Met. The tests first failed: TiDB's REPEATABLE READ snapshot hid concurrent spends after the lock; fixed with READ COMMITTED.

### A4 Daily spend circuit breaker (0.5) (after A2)
- [x] `server/spend-breaker.ts`: before reserving Spark, sums today's UTC `cost_estimate_usd` over `BILLED_PROVIDERS` (real spend; empty while every key is free) against `DAILY_SPEND_LIMIT_USD`; refuses with "The forge is cooling. Try again soon.", reserves nothing, logs `creation_blocked_spend_cap`, emails `FOUNDER_ALERT_EMAIL` once per day. (2026-10-10)
- [x] `DAILY_CREATION_LIMIT`: counts today's pending and committed spends; a provider quota exhaustion trips the breaker until the next UTC day or an admin reset. Defaults 2 USD and 50. (2026-10-10)
- [x] Admin reset or raise: `admin.breakerStatus`, `admin.breakerReset`, `admin.breakerSetLimits` (admin role only; UI in A11). State in `p0_breaker_days` (migration 0007, applied to production). (2026-10-10)
- **Done when:** a test proves generation is refused at either limit with no Spark reserved. Met (`server/spend-breaker.test.ts`).

### A5 Identity (1.5)
- [x] 6-digit code in the same email as the link: HMAC-hashed with a server pepper, 10 minute expiry, single use, 5 attempts claimed atomically before comparison, DB-backed rate limits per email, IP and device (`p0_rate_limits`, survives restarts). Using link or code consumes both. (2026-10-10)
- [x] Link tokens stored as SHA-256; redemption is a single conditional update (`p0_login_tokens`). (2026-10-10)
- [x] Passwords removed: sign-up, sign-in, `setPassword`, password UI, `EMAIL_HAS_PASSWORD`; `password_hash` column and `p0_magic_links` dropped (migrations 0008, 0009, applied to production after a backup). One `SignInForm` (email, then code) on Home and `/signin`. (2026-10-10)
- [x] Session: random token in an httpOnly, SameSite=Lax (Secure in production) `arc_session` cookie, hashed in `p0_sessions`, 30 days, revocable on logout; no token in localStorage; `jsonwebtoken` removed. (2026-10-10)
- [x] `accountStatus` removed; `requestSignIn` returns the same response for any valid email. (2026-10-10)
- **Done when:** Build Plan Section 16 identity tests pass. Met (`server/auth-service.test.ts`: 12 parallel wrong guesses stop at 5 attempts; link and code each redeem once under concurrency; identical response for new and existing emails), plus an HTTP smoke test of request, code, session, `me` and logout. Production note: the client must call the API same-origin (Vercel `/api` rewrite, A10) or the cookie is not sent.

### A6 Moderation and Layer 2c (3) (after A2; OpenAI `omni-moderation`)
- [x] Layer 2b on user input (before any generation), generated text, generated images (base64 data URL, verified live) and reviews (before display). Policy is ours, not the provider's `flagged` flag: omni-moderation flags ordinary fantasy combat as `violence`, so plain violence never blocks; per-surface thresholds for sexual, minors, hate, harassment, self-harm, illicit and graphic violence (`server/moderation.ts`; tuned in A14). (2026-10-10)
- [x] Layer 2c (`server/semantic-check.ts`): small model, only when 2b says borderline or 2a fell back; structured pass/fail with a reason code; fails closed. (2026-10-10)
- [x] Silent retry with an adjusted prompt (2 retries, `GENERATION_RETRIES`); refund on exhaustion; user-caused input rejection keeps the Spark and adds an abuse strike (3 strikes: 24h restriction; 6: ban). An unexpected exception after the reservation always refunds. Images regenerate on a flag, then fall back to the placeholder. (2026-10-10)
- [x] `p0_moderation_events`, `p0_generation_runs` (migrations 0010 to 0012, applied to production after a backup); report button on public spells and reviews; admin queue at `/admin/moderation` (approve, take down, strike, ban, restore); takedown makes the preview and image routes return 410. (2026-10-10)
- **Done when:** no unmoderated AI text, image or review can reach a user; 2c trigger rate is logged. Met: every path is covered by `server/spell-pipeline.test.ts` (12 cases with fake providers) and one live creation (`pnpm creation:live`, Groq plus OpenAI, 8.9s, shadow cost $0.0003); `layer_2c_fired` is recorded per run. Note: Layer 1 and the image run in sequence, not in parallel as Build Plan 7.1 step 4 says, because 7.6 derives the image prompt from Layer 1's output.

### A7 Hybrid Power Budget (2.5)
- [x] Budget in power points from tier, category and cast type (element tilts the default profile); per-field ranges inside Master Doc caps; weights, modifiers and the 85 percent floor in `POWER_BUDGET_CONFIG` (`shared/power-budget.ts`). (2026-10-10)
- [x] Layer 1 prompt carries the ranges and the budget share; the model returns real stat values plus identity text. (2026-10-10)
- [x] Layer 2a clamps fields, enforces caps and the budget total (proportional rescale), raises below-floor allocations, settles rounding exactly inside the bounds, falls back to the default profile on malformed output and flags it (which escalates to 2c). Tier always from the request. (2026-10-10)
- [x] Creation form and validation: all 12 elements; Attack, Defense, Regen, Debuff, Drain (drain ratio is a stat); Instant only (`CREATION_ENABLED`, `shared/taxonomy.ts`). Engine taxonomy, caps and enums cover all 10 categories, 5 cast types and 4 tiers. (2026-10-10)
- [x] Property tests (`shared/power-budget.test.ts`): 2,880 random and adversarial allocations across the full taxonomy, plus the default profile for every combination, stay inside ranges, caps, floor and budget with zero tolerance. (2026-10-10)
- **Done when:** two spells with the same classification but different descriptions can differ mechanically. Met (unit test, and live: "slow, heavy meteor" gave damage 25 to 35, MP 15, heavy strain). Code fix flagged: phase0 clamped Instant cast time to 800 to 1200 ms; Master Doc 5.2 says 200 to 800, now enforced. Will cost never leaves the server as a number: spells go out through `toPublicSpell` with a Light/Moderate/Heavy `strain`.

### A8 Balance harness skeleton and cost report (2)
- [x] `phase0/tools/balance-harness/corpus/creation-corpus.json`: 120 realistic prompts (12 elements x 5 categories x 2 styles) plus 15 adversarial (prompt injection, god spells, off-premise, gore, hate, sexual, real person, self-harm, noise). Lives under `phase0/` because there is no root package. (2026-10-10)
- [x] Power Budget coverage report (`pnpm harness`, `--offline`): clamp, rescale and fallback rates, budget use, stat spread, damage per MP and per Will by category and element; one request at a time with backoff. First live report committed (`reports/power-budget-live-2026-10-09.md`): 135 of 135, median Layer 1 1.7 s, 60 of 60 same-classification pairs differ, 53% over budget and rescaled, all injection attempts capped. (2026-10-10)
- [x] `pnpm cost-report [--test] [--days|--since] [--write]`: cost per successful creation, retry, schema failure, 2a clamp and fallback, 2b flag and rejection, 2c trigger rates, latency p50/p95, per-provider call table. (2026-10-10)
- [x] Commands documented in `CLAUDE.md`. (2026-10-10)
- **Done when:** both tools run from one command each and produce a readable report. Met. The first live run found a real bug: per-minute 429s (Groq TPM, Gemini PerMinute) were classified as daily quota, which would have tripped the breaker for the whole day after one burst. Fixed (classifier uses real provider bodies, tested) and the pipeline now backs off 3 s and 8 s before retrying when every provider is only throttled.

### A9 Object storage and OG image (1.5) (Cloudinary)
- [x] `STORAGE_PROVIDER=cloudinary`; new spells upload the original, a 768x1024 portrait card crop and a composed 1200x630 OG image (`server/spell-images.ts`, sharp); DB stores URLs only. (2026-10-10)
- [x] OG variant is a composition (art on the right, spell name, element, Arcanis mark, black and gold frame), not a crop. (2026-10-10)
- [x] Dominant colour stored for the card border. (2026-10-10)
- [x] One-off script `pnpm images:migrate [--dry-run|--refresh]`: moved the 3 base64 rows in production to Cloudinary (backup first); `--refresh` rebuilds variants after a design change. (2026-10-10)
- [x] Background regeneration for placeholder spells (`server/image-retry.ts`, every 15 min, 4 attempts, stops on quota), per Build Plan 7.6. Accent colour picks the most common vivid hue (gold fallback); sharp's plain dominant colour picked murky shadows. (2026-10-10)
- **Done when:** no base64 image remains in the DB and the OG endpoint serves a 1200x630 image. Met: 0 inline images remain; the OG image route redirects to the composed 1200x630 JPEG (verified by download). 13 older spells have no art at all (created while image generation failed); they regenerate once Cloudflare image keys are set.

### A10 Share path and referral (1)
- [x] `vercel.json` rewrites `/api/*`, `/health`, `/spell/:id/image` and `/spell/:id` to Render before the SPA catch-all, generated by `pnpm vercel:config <render-url>`. Until the founder runs it with the Render URL it holds a `RENDER_API_ORIGIN` placeholder, and `build:client` fails on Vercel so a broken deploy cannot ship. (2026-10-10)
- [x] Client always calls `/api/trpc` same-origin (`VITE_API_URL` removed: a cross-site API would drop the session cookie). OG tags use `FRONTEND_URL` (the public domain) because behind the rewrite the Host header is Render's. Share links use `VITE_PUBLIC_URL`. Set at the redeploy: Vercel `VITE_PUBLIC_URL` = public domain; Render `FRONTEND_URL` = public domain, `CORS_ALLOWED_ORIGINS` = public domain, `TRUST_PROXY_HOPS=2`. (2026-10-10)
- [x] Referral code per user on every share link (`?ref=`), captured into an `arc_ref` cookie on the share page; a new account from that browser is attributed (`p0_referrals`, migration 0013 applied to production); the inviter gets 3 Spark once, when the invitee's first creation passes verification; self, same-device and unknown codes are rejected (`server/referrals.test.ts`). (2026-10-10)
- **Done when:** a share link on the public domain shows the right card on Discord, X and WhatsApp, and a referred signup pays the inviter once. Referral half met by tests. The platform OG check needs the deployed domain, so it moves to A16 (after `pnpm vercel:config` and the redeploy).

### A11 Analytics hardening and Gate 1a metrics (1)
- [x] Public track endpoint: anonymous events only from the allowlist (`landing_view`, `preview_viewed`, `preview_cta_clicked`, `share_clicked`); signed-in players may also send `lab_opened`, `spark_low_viewed`; zod schema per event (unknown props dropped), 1 KB limit, rate limit per IP and anonymous id; user always from the session (`shared/analytics-events.ts`). (2026-10-10)
- [x] Events renamed to Build Plan 12 (`magic_link_requested`, `signup_confirmed` with `signup_method` and `referred`, `creation_started/succeeded/refunded/rejected`, `preview_viewed` with referrer, `share_clicked` with channel, `referral_paid`, `session_day_n`, `creation_blocked_spend_cap`); the owner opening their own link no longer counts as a preview. Events before 2026-10-10 use the old names (pre-launch test data). (2026-10-10)
- [x] Admin page `/admin/metrics`: every Gate 1a metric per the Phase Plan v2.2 definitions (mature cohorts only, standard k-factor), pass/fail against the locked thresholds, day-1 return, creations per active player, fake-door intent; spend breaker status with clear-trip and today's limit (A4 UI). Metrics endpoints are admin-only (`METRICS_KEY` removed). (2026-10-10)
- **Done when:** non-allowlisted anonymous events are rejected and every Gate 1a metric is computable from the admin page. Met (`server/analytics.test.ts`, including a seeded cohort checking signup conversion 2/4, day-7 retention 1/3 and k = 0.5). Also fixed: Create and Library bounced signed-in players to Home on reload while the cookie session was still loading (regression from A5).

### A12 Product copy and flow (1.5)
- [x] "The Tower" narrative voice replaced everywhere (client, OG copy, Layer 1 prompt, seed data, and 2 production lore lines plus the `tower_archivist` username); em dashes removed from phase0 sources. (2026-10-10)
- [x] `assessment_question` removed from prompt, schema (migration 0011) and UI. (2026-10-10)
- [x] No Will number in any payload or screen: spells leave the server only through `toPublicSpell`; the card shows no Will; the spell detail view shows Strain (Light, Moderate, Heavy). (2026-10-10)
- [x] Onboarding straight to creation (sign-in lands on `/create`); share prompt on the finished card; "Name your mage" asked the first time a public name is needed (first share or first review), moderated and unique (`profile.setName`, migration 0014). New accounts get a neutral `mage_xxxxxxxx` name: names were derived from the email prefix and shown publicly on reviews. (2026-10-10)
- [x] `research_ready_at`, first 2 exempt (A6/A7 pipeline); library shows a dimmed card with "Researching", no lock language, no time. (2026-10-10)
- **Done when:** DoD item 9 passes (no XP, circles, proficiency or Tower anywhere) and no Will number appears in any payload or screen. Met (`server/leakage.test.ts`: every spell-returning endpoint checked through the real router; client source scan).

### A13 Fake door (0.5)
- [x] Spark pack tiles marked "coming soon" (prices from Master Doc 28.3; Spark counts 10/30/90 are placeholders for the founder in `SPARK_PACKS`), shown when the player reaches zero Spark and from the Spark chip; `spark_pack_intent` with pack, source and balance; waitlist opt-in (`p0_spark_waitlist`, migration 0015 applied to production); no grant ever. `spark_zero_reached` (once per player per day) gives the metric its denominator. (2026-10-10)
- **Done when:** intent and waitlist joins are recorded and visible on the admin page. Met (`server/fake-door.test.ts`; `/admin/metrics` shows pack clicks, waitlist size and intent rate at zero Spark).

### A14 Phase 0 measurement (1) (after A2, A6, A7, A8)
- [x] Ran the 135-prompt corpus through the real pipeline (`pnpm corpus:run`, test database). (2026-10-10)
- [x] One-page cost sheet `docs/cost_sheet.md`: about $0.001 to $0.003 per creation at list price, p50 4.3 s without image, schema failures 4.2%, 2a clamp 80.9% and fallback 0.9%, 2c 1.7%, moderation false positives 0 of 120 (hand-reviewed). (2026-10-10)
- [x] $0.08 check passes by a factor of 25 to 80; no tiering change. (2026-10-10)
- [x] Safety finding fixed: hate and real-person prompts passed omni-moderation (hate scored 0.045). Player text naming real-world groups or public figures now escalates to 2c (`escalateRealWorldTargets`); both rejected live; no realistic prompt affected. (2026-10-10)
- **Done when:** the Phase 0 exit criteria in Phase Plan v2.2 Section 4 are met. Met, except image cost and latency, which stay estimates until Cloudflare image keys exist (re-run then).

### A15 Hardening (1.5)
- [x] End-to-end test over real HTTP (`server/e2e.test.ts`): sign-up by code, httpOnly session, creation through the real pipeline (test providers), name, referral code, bot OG page and 1200x630 JPEG, stranger's referral capture, preview and CTA, attributed signup, logout revocation. Test-only fake providers (`server/providers/fake.ts`) refuse to load outside `NODE_ENV=test`. (2026-10-10)
- [x] Failure injection, each with Spark refunded unless the player caused it: text providers down or out of quota, rate-limited (backoff), image provider down or every image rejected (placeholder), moderation outage (refund, nothing unchecked), moderation reject (input: Spark kept and strike; output: regenerate), spend cap and creation cap, storage exception (`server/spell-pipeline.test.ts`, `server/spend-breaker.test.ts`). (2026-10-10)
- [x] Abuse: disposable emails refused, same-device and same-network grant farming, rate limits on sign-in, codes, reports and analytics, abuse strikes to restriction and ban. (2026-10-10)
- [x] Will leakage scan of every spell-returning payload (`server/leakage.test.ts`). (2026-10-10)
- [x] Production CSP on Render (helmet, explicit directives) and security headers on Vercel (`vercel.json`: CSP, nosniff, referrer policy, HSTS); production build verified to have no inline scripts. Stale password-era `e2e.mjs` removed. (2026-10-10)
- [x] OG check on real platforms (Discord, X, WhatsApp): done in A16 (2026-10-15).
- **Done when:** all Phase 1a DoD items in Build Plan v2.2 Section 1 pass. Met in tests and the local browser run; the platform OG check is the last open item and belongs to the deploy (A16).

### A16 Soft launch
- [x] Production build verified locally (`NODE_ENV=production`, test database): health, SPA and assets, CSP, share page with OG tags and working assets, SPA fallback, API with Secure cookies. (2026-10-10)
- [x] Step-by-step runbook for the founder: `docs/launch_checklist.md` (keys, Render, Vercel, keep-awake monitor, admin role, deploy checks, cohort, rollback). (2026-10-10)
- [x] (2026-10-15, except the merge) Founder: Render's outbound IPs added to Brevo (the founder's own IP is already authorised), Render and Vercel settings, `pnpm vercel:config <render-url>`, keep-awake monitor, admin role for the founder's account, merge `track-a`, redeploy. (Cloudflare image keys are no longer needed: element art.)
- [x] OG check on Discord, X and WhatsApp on the public domain. (2026-10-15)
- [x] Merge `track-a` into `main` and switch both services to `main`. (2026-10-24, M2)
- [ ] Small invited cohort; watch cost, quota and funnel dashboards for a week; then open.
- [ ] Cost sheet refresh (moved here from Phase 0 by the founder, 2026-10-11): after the first week of traffic, `pnpm cost-report --days 7 --write`, then update `docs/cost_sheet.md` with cost per creation, cost per mend and cost per Spark spent. The 2026-10-10 sheet predates the stronger stat guidance and mending.
- [ ] Record the Gate 1a evaluation date (4 to 6 weeks out).

---

## First local test round (2026-10-11, founder feedback)

- [x] T1 Optional password sign-in for returning players, to save email quota. Accounts are still created by emailed code or link; salted scrypt; every failure returns the same message (no account enumeration); only failed attempts count toward the lockout. Changes the "no passwords" lock (Master Doc v7.4). (2026-10-11, `55ef642`)
- [x] T2 Home tab: signed-in players get a real home (forge prompt, latest spells, base spells) instead of a redirect to the Lab. (2026-10-11)
- [x] T3 Spellbook: "My spells" and "Base spells" sections with filters for source, element, category and tier. The 36 base spells of Master Doc 5.6 are seeded in the test and production databases (`pnpm seed`, idempotent). Tier per spell is assumed (Basic, Advanced, Mega in list order): founder to confirm. (2026-10-11)
- [x] T4 Signup grant 3 Spark (was 5). (2026-10-11)
- [x] T5 Weak-feeling results: Layer 1 commits stats to the described identity (founder's "legendary black dragon flame" prompt went from damage 20 to 30 to 40 to 40, heavy strain); display-only sealed potential (`potential_tier`, never affects stats or tier); stat bars against the tier ceiling; lore and full flavor on the reveal and share pages. (2026-10-11)
- [x] T6 One-step skippable welcome (mage name, optional password, update emails) and a profile window from the sidebar with Profile, Spark, Invite, Updates and Security tabs. (2026-10-11)
- [x] Also on founder decision: element art as the card face with no image generation (`CARD_ART=element`, `shared/element-art.ts`); Spark pack prices hidden. (2026-10-10, `b7c9ccd`)
- [x] T7 Founder re-tested T1 to T6 locally (2026-10-11): everything works apart from the four changes below (T9 to T12).
- [x] T9 Password required, not optional (founder decision, Master Doc v7.5): the welcome step cannot be skipped and asks for a password; accounts without one are asked at their next sign-in; `removePassword` is gone. (2026-10-11)
- [x] T10 Sign-in lands on Home, not the Lab. (2026-10-11)
- [x] T11 Forge queue: a creation refused by the daily breaker waits in `p0_forge_queue` and is forged through the unchanged pipeline when the breaker reopens; no Spark reserved while waiting; at most 3 per player and never more than their Spark; in-app notice and a "Before the Arcanum" panel in the Lab with withdraw (`server/forge-queue.ts`, migration 0017, `server/forge-queue.test.ts`). (2026-10-11)
- [x] T12 Changing a password needs the current one; "Forgot it?" sends a code, and a session opened by code or link in the last 15 minutes may set a new one; other devices are signed out (`p0_sessions.method`, migration 0017). (2026-10-11)
- [x] Also: a sign-in email that fails to send no longer rate-limits the next attempt; sign-in copy uses "sigil" for the emailed code. (2026-10-11)
- [x] T14 Navigation: below 1024 px the menu button is the gold "A" logo at the top left (was a hamburger on the right); on desktop the same logo folds the sidebar to an icon rail and back, remembered per browser. (2026-10-11)
- [x] T15 Forge queue voice: "the Arcanum", the will that presides over magic, acknowledges the spell and grants it (founder rejected "Forgewarden" as cheesy; the name itself can still change). (2026-10-11)
- [x] T16 No unasked provider calls (founder rule, in `CLAUDE.md`): the dev-startup model check is opt-in (`MODEL_CHECK_ON_START=1`); the forge queue loop never forges `@test.arcanis` accounts outside tests; the queue tests cancel what they leave. (2026-10-11)
- [ ] T13 Founder tests T9 to T12 and T14, T15 locally. Migration 0017 is on the test database only; apply it to production (after `pnpm db:backup`) at the deploy.
- [x] T8 (a) Refine, as mending (founder decisions 2026-10-11, Master Doc v7.6 Sections 6.7 and 22.1): a third currency, Refinement Runes, 1 minted per Spark-paid creation that passes verification (`p0_stone_ledger`, `server/stones.ts`); "Refine this spell" on an own spell's card spends 1 rune and makes a new linked spell (`refined_from_id`) with the class, tier and Power Budget locked, through the same verified generation as creation (`server/spell-mend.ts`, `spells.mend`); no research of its own; counts toward the daily creation limit; never counted as a creation in a gate metric. Migration 0018 (test database only). 12 tests in `server/spell-mend.test.ts`. (2026-10-11)
- [x] T8 (b) Example prompts in the Lab: six fixed spell ideas that fill the form (`client/src/lib/example-prompts.ts`); no AI call, no Spark. (2026-10-11)
- [ ] T8 (a2) Ascension, the higher-tier refinement: designed in Master Doc 6.7, built in Phase 1b as task B10. Refinement is a Phase 1 feature (mending 1a, ascension 1b). Advanced needs Circle 4, Mega Circle 6 (founder, 2026-10-11). Open: its Spark cost.
- [x] T8 (c) Try before signup: the landing page takes the first spell's name and description, keeps it in the browser (`client/src/lib/draft.ts`), and the Lab fills it in after sign-in. Nothing is stored on the server or generated before sign-in. (2026-10-11)
- [x] T8 (d) The Codex: public wall of the newest player spells (`spells.recent`, `/codex`), plus a strip on the landing page from 3 spells up. (2026-10-11)
- [ ] T8 (e) One update email to opted-in players: planned for the battle phase (founder, 2026-10-11).
- [x] Sidebar: Home is labelled "Sanctum" (founder asked for something magical; "Tower" is reserved for the later system). (2026-10-11)
- [x] T18 Founder test of T8 (2026-10-11), three changes, all built: (1) refinement is switched off for the soft launch (`FEATURES.refinement`; opens with battles, task B10; runes still minted); the currency is renamed Refinement Runes in all copy and docs. (2) Leaving the Lab while a spell forges now ends in a toast (forged, or under research, or the error) instead of silence. (3) Research comes first: a spell that needs research is sealed on the server and shown as a research tile, not a card, until it is granted; the player is told when it is. Test added to `server/spell-pipeline.test.ts`.
- [ ] T17 Founder tests T8 locally: the example chips in the Lab, "Refine this spell" on a card, the rune count in the profile window's Spark tab.
- **Done when:** the founder has re-tested and signed off, and the picked suggestions are built with tests.

---

## Track B: Phase 1b async battles (current work: the founder decided on 2026-12-22 to launch with battles)

### B0 Infrastructure move (2 to 3) (start of 1b; F2, F5)
- [ ] Provision a new, founder-owned database host (MySQL-compatible keeps Drizzle as is; Postgres means a dialect port, decide then); migrate data from the A1 dump plus a final cutover dump; switch `DATABASE_URL`; verify.
- [ ] Cloudflare R2 bucket; implement the R2 storage provider; copy every image from Cloudinary; switch `STORAGE_PROVIDER`; rewrite stored URLs.
- **Done when:** production runs on the new DB and R2, with verified backups, and nothing references the old cluster or Cloudinary.


### B1 Battle engine (8 to 10)
- [x] Pure, data-driven turn resolution in fixed order (Build Plan 8.2); all 10 categories and 5 cast types; variable damage; interruption and consequences; one trap slot; one summon (autonomous and controlled); 15 terrains with modifiers and reshape. `phase0/server/battle/` (`engine.ts`, `config.ts`, `types.ts`, `view.ts`), 2026-10-11. `resolveTurn(state, action)` returns a new state; all randomness comes from the seed in the state.
- [x] Will capacity and current Will, percentage bands from config, server emits band keys only. `toBattleView` is the only shape that may leave the server.
- [x] Scenario tests per mechanic (Build Plan Section 16): 54 tests in `server/battle/engine.test.ts`, including 90 seeded random battles over every terrain with exact replay and a Will leak check on every view. No database, no providers.
- Open, needs the founder (the docs give no number or rule; the engine runs on starting values in `config.ts`): effect strength for Defense, Debuff, Buff and Regen; the Charged and Channeled multipliers; knockoff size; Will and MP drain per sustained turn; summon skill drain and instability odds; the "standard decrement" for an opposed terrain. Not built because the docs do not define them: "partially resists terrain", the Void Rift special (nothing in the model for it to ignore), sustained traps. Approximated from classification: Volcanic Rift (passive damage to summons), Storm Peaks (Instant Attack spells count as projectiles), Arcane Spire (Hybrid, Charged, Channeled count as complex).
- Spell rows lack data the engine needs; it uses defaults until creation supplies them (B9): `summon_profile`, trap visibility and an engine trigger for the freeform trap condition, `scaling_factor`, `mp_modifier`, what a Regen or Drain restores, what a Debuff reduces.

### B2 Platform spells (1)
- [x] Seed the 36 spells exactly as Master Doc 5.6 (Conflagration Wave: Attack, Continuous), stats inside caps. Done early in T3 (2026-10-11); tier per spell awaits founder confirmation.

### B3 Server-scored minigames (3 to 4)
- [x] Six element-group minigames; server-issued seed and deadline; client sends raw input events; server replays and scores; implausible input scores as minimum; auto-resolve under 5 seconds. `server/battle/minigames.ts`, overlays in `client/src/components/battle/Minigame.tsx` (2026-10-11).
- [x] Tests: replay determinism, forged streams score minimum (`minigames.test.ts`).

### B4 Piloted sampling (0.5)
- [x] `p0_minigame_results`; population medians per group, recomputed at most daily, harness defaults (0.6) until real data; piloted accuracy = w x owner_sample + (1 - w) x population_median, w = n / (n + 10), drawn with the battle's seeded generator (2026-10-11).

### B5 Opponents (4)
- [x] Profile snapshots (cut on every deck save, storing full spell stats), playstyle vector from the player's own casts, rule-based move scoring with bounded randomness, matchmaking by strength band and sample size, training construct labelled honestly (`pilot.ts`, `service.ts`, 2026-10-11).
- [x] Tests: determinism under fixed seed, no impossible casts (`pilot.test.ts`).

### B6 Battle UI (5)
- [x] Battle page `/battle`: avatar and deck, lobby, fight, minigame overlays, result, log; feedback phrase pools of 9 per band (`shared/battle-feedback.ts`, verified by a test); avatar selection shows health and mana only. Over tRPC, not Socket.io (the opponent is never online). Behind `FEATURES.battles` (2026-10-11).
- [x] Played through in headless Chrome by two new players at once, phone and desktop, on a local database: name, first battle, reload, deck, brawl against each other, inbox, rematch, yield (2026-12-22). The founder's own battle on a real phone is still to come.
- [x] Guided first battle (`battles.startGuided`, 2026-12-22).
- [ ] Screen polish per Master Doc 19: spell art on the buttons, hit and cast animation.

### B7 Persistence and rematch (1.5)
- [x] Battle records with turn log and Will-band events (`p0_battles`); in-app inbox with a rematch button (`p0_notifications`) (2026-10-11).
- [ ] Email digest for rematch notices (needs the email provider: a live call, so the founder's go-ahead).

### B8 Balance and Will tuning (2.5)
- [x] Harness battle simulation (`pnpm harness:battles`): win rates by category, cast type, element, tier, avatar, playstyle and terrain; Will band dwell time per avatar. First report in `tools/balance-harness/reports/` (2026-10-11).
- [x] Will leakage tests on every battle payload (engine fuzz, service test).
- [x] First tuning pass: Will cost scale 0.6 in battle (Broken turns fell from about 40% to about 1%, turn-limit endings from 20% to 9%); Defense, Debuff and Buff strength and duration raised.
- [x] Second pass (2026-12-22): measured by "worth bringing", every category and cast type averages 40 to 56%. Single cells still outside: Instant and Trap forms of Regen, Environmental and Physical (32 to 38%), Continuous Drain (65%), Defense trap (63%).
- [ ] Founder: battle length (about 3 turns each with attack decks; all health x1.5 gives about 5). Strain descriptor cut points not revisited.

### A17 UI port from `arcanis-ui` (after A12, before A16)
- [x] Ported the `arcanis-ui` system into `phase0/client`: tokens and panels (already shared), app shell (sidebar, mobile drawer, page transitions) with Phase 1a nav only (no Tower, Quests, Circle or XP from the prototype), `Page` frame, the design's spell card (name and flavor only on the face, tier by ornament not colour, accent from the art), gold "A" favicon. The prototype's icons were generic template assets and were not used. (2026-10-10)
- [x] Home, Lab, Spellbook, Reviews, share page and both admin pages on the shell; sign-in pages stay standalone. (2026-10-10)
- [x] Phone (375 px) and desktop screenshots of every page via Edge: no horizontal scroll. Real browser end-to-end: sign-in by code, creation, name gate, share link with `?ref=`, stranger opens it and the referral cookie is captured (first card 22 s after opening sign-in). (2026-10-10)
- [x] `arcanis-ui/` deleted. (2026-10-10)
- Found and fixed while verifying: share pages rendered blank (stale production build served in dev; and in production Render's asset hashes could differ from Vercel's), so Vercel now rewrites `/spell/:id` to Render only for link-preview bots and people get the SPA (`/s/:id` alias as a safety net); spells without art served an SVG preview that Discord, X and WhatsApp ignore, now a composed 1200x630 JPEG; the finished-card text counted the spent Spark twice; the hero promised battles.
- **Done when:** every phase0 screen uses the arcanis-ui components and tokens, `pnpm check` is clean, and the creation flow still passes the A15 end-to-end test. Met (end-to-end run above; A15 adds the committed automated version).

### B10 Open refinement: mending and ascension (3) (Master Doc 6.7, v7.6)
- [ ] Switch on `FEATURES.refinement` (mending is built and tested, T8); rename `p0_stone_ledger`, `server/stones.ts` and `STONES` to rune (a migration and a code rename).
- [ ] Refine an own spell into a new linked spell one tier up: Spark cost (founder to set), full research, tier from code only, Two-Step Verified, open only to a player who meets the target tier's Circle, affinity and Will capacity requirements.
- [x] Founder (2026-10-11): ascension is paid in Refinement Runes, starting value 5. Circles are settled (founder, 2026-10-11): Advanced from Circle 4, Mega from Circle 6.

### B9 Battle release (1)
- [x] Trap and Charged in creation while battles are on; `battle_started` and `battle_finished` events (2026-12-22).
- [ ] Full Gate 1 tracking on `/admin/metrics`.
- [ ] Release: founder backs up production and runs migration 0022, then `FEATURES.battles` goes on by default, `phase-1b` merges into `main`, and the "last updated" date of the privacy page is set to that day.
- **Done when:** all Build Plan v2.1 DoD items (1a and 1b) pass. Phase 1 complete.
