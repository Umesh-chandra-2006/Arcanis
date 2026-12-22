# Arcanis: Soft Launch Checklist (task A16)

Everything in code is done and tested on branch `track-a` (A0 to A15, A17). These steps need the founder's accounts. Do them in order.

## 1. Accounts and keys (`.env` locally, the same values in Render, Step B)

- [x] **Images:** not needed. Phase 0/1a uses element art as the card face (founder decision 2026-10-10, `CARD_ART=element`).
- [x] **Email:** Brevo IPs authorised by the founder and verified for local use. For production, also add Render's outbound IPs (service, Connect, Outbound). Alternatively, turn off "Authorised IPs" in Brevo (Settings, Security), or verify a sending domain in Resend and set `RESEND_FROM` to an address on it. Without one of these, sign-in emails reach only the founder's own inbox.
- [ ] `FOUNDER_ALERT_EMAIL`: where the app emails the founder, once a day at most, when the daily breaker pauses creation. Value: the founder's own email (decided 2026-10-11). Set it in Render only; in the local `.env` it would send a real email from a dev server.
- [ ] `JWT_SECRET`: a long random value (it peppers sign-in code hashes). Keep the current one if already set.

## 2. Fresh deploy, step by step (founder, 2026-10-11)

The API runs on Render and the client on Vercel. The public domain is now `https://arcanis.world` (2026-11-01), with `www` redirecting to it. The steps below were written before the domain, so they use the Vercel project's own address (`https://<project>.vercel.app`). Both services deploy the same GitHub repo, `Umesh-chandra-2006/Arcanis`, root directory `phase0`, branch `main` (or `track-a` until it is merged). Do the steps in this order, because each service needs the other's address.

### Step A. Vercel: create the project (gives you the public address)

- [x] Done 2026-10-15: project created, Production Branch `track-a`, address **https://arcanis-three.vercel.app**.
- [x] vercel.com, Add New, Project, import the `Arcanis` repo.
- [x] **Root Directory:** `phase0`. **Framework Preset:** Other. Leave the build command, output directory and install command empty: `phase0/vercel.json` already sets them (`pnpm build:client`, `dist/public`), and Vercel picks pnpm from the lockfile.
- [x] **Production Branch** (Settings, Git, after creation): `main`, or `track-a` until the merge.
- [x] Deploy once. Note the address Vercel gives the project: `https://<project>.vercel.app`. This first deploy works for browsing, but share links are wrong until Step C.

### Step B. Render: configure the API service (`arcanis-jpm1`)

- [x] Done 2026-10-15: `/health` answers `OK`, and Vercel forwards `/api` to it.

- [x] Settings: **Root Directory** `phase0`; **Branch** the same as Vercel; **Runtime** Node.
- [x] **Build Command:** `pnpm install --frozen-lockfile --prod=false && pnpm build`. The `--prod=false` matters: with `NODE_ENV=production` set, pnpm would otherwise skip the build tools (Vite, esbuild) and the build fails.
- [x] **Start Command:** `pnpm start`. **Health Check Path:** `/health`. **Instance type:** Free.
- [x] Environment, set fresh (decision F8). Delete anything left from the old app that is not in this list.

| Key | Value |
|---|---|
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22` |
| `DATABASE_URL` | the production value from the local `.env` |
| `JWT_SECRET` | the value from the local `.env` (it peppers sign-in codes; keep it stable) |
| `SPELL_LLM_PROVIDER`, `SPELL_LLM_API_KEY`, `SPELL_LLM_FALLBACK_PROVIDERS` | from the local `.env` (Groq, with Gemini as fallback) |
| `GEMINI_API_KEY`, `OPENROUTER_API_KEY` | from the local `.env` |
| `MODERATION_PROVIDER` | `openai` |
| `OPENAI_API_KEY` | from the local `.env` |
| `STORAGE_PROVIDER` | `cloudinary` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | from the local `.env` |
| `EMAIL_PROVIDER` | `brevo,resend` (Brevo first, Resend as fallback) |
| `BREVO_API_KEY`, `BREVO_FROM`, `RESEND_API_KEY` | from the local `.env` |
| `CARD_ART` | `element` |
| `FRONTEND_URL` | `https://arcanis-three.vercel.app` (no trailing slash) |
| `CORS_ALLOWED_ORIGINS` | `https://arcanis-three.vercel.app` |
| `TRUST_PROXY_HOPS` | `2` |
| `DAILY_SPEND_LIMIT_USD` | `2` |
| `DAILY_CREATION_LIMIT` | `50` (raise after the first week) |
| `FOUNDER_ALERT_EMAIL` | the founder's email |

Do **not** set `TEST_DATABASE_URL`, `MODEL_CHECK_ON_START`, `PORT` (Render provides it) or any `VITE_` key on Render.

- [x] Save, then Manual Deploy, Deploy latest commit. When it is live, `https://arcanis-jpm1.onrender.com/health` must answer `OK`.
- [ ] Brevo: Render's outbound IPs were authorised in an earlier deploy (founder, 2026-10-11). If sign-in emails do not arrive, compare them with the service's Connect, Outbound list; they can change.

### Step C. Vercel: set the public address and redeploy

- [x] (2026-10-15) Settings, Environment Variables: `VITE_PUBLIC_URL` = `https://arcanis-three.vercel.app` (Production). No other variable is needed; the client always calls `/api` on its own origin, and `vercel.json` forwards that to Render.
- [x] Deployments, the latest one, Redeploy (the value is baked in at build time).

### Step D. Keep the free Render instance awake (decision F3)

- [x] (2026-10-15, cron-job.org) cron-job.org or UptimeRobot: GET `https://arcanis-jpm1.onrender.com/health` every 10 minutes, with an alert to the founder on failure. Run no other free Render service on the account.

### Already done in the repo

- [x] `vercel.json` points at `https://arcanis-jpm1.onrender.com` (2026-10-11).

## 4. Database

- [x] Production migrated to **0018** on 2026-10-11 (0017: forge queue table, session method column; 0018: Refinement Rune ledger, `p0_spells.refined_from_id`, `p0_generation_runs.kind`), after a backup that passed `db:restore-check` (`D:\Arcanis-backups\arcanis-...-2026-10-10T21-00-56-850Z.sql`). Any later migration: `cd phase0 && pnpm db:backup`, then `pnpm db:migrate`.
- [x] Production migrated to **0019** on 2026-10-15 (Codex column, votes, feedback), after a backup that passed `db:restore-check` (`D:\Arcanis-backups\arcanis-...-2026-10-14T20-31-58-884Z.sql`).
- [x] Spells forged before 0018 minted no Refinement Rune, and there is no retroactive grant (founder, 2026-10-11). Existing players earn their first rune with their next spell.
- [x] The 36 base spells are seeded in production (2026-10-11). `pnpm seed` is idempotent if it needs re-running.
- [x] The founder's account is an admin in production (2026-10-11; the admin pages are `/admin/metrics` and `/admin/moderation`). It has no password yet, so its next sign-in is by emailed code and then asks for one.

## 5. Deploy and verify

- [x] Sign up on the public domain with a real inbox; enter the code; choose a password at the welcome step; create a spell; the card shows its element art. Sign out and back in with the password. Try "Forgot it?" once. Forge a third spell: it must show as "research under way" (no card), and be granted with a notice some minutes later. There must be no refine button (refinement opens with battles).
- [x] Paste a share link into Discord, X and WhatsApp: the card (1200x630, spell name, Arcanis frame) must show. This closes the last A15 item.
- [x] `/admin/metrics`: breaker open, today's counts move.
- [x] Also verified by the founder (2026-10-15, all green): Spark confirmation, the Codex question and votes, the Sanctum at `/sanctum`, the landing page signed in and out, the password show/hide toggle and retype.
- [ ] Feedback page and first-spell prompt reach `/admin/feedback`: `p0_feedback` was still empty after the run, so this is unconfirmed.
- [x] Merge `track-a` to `main` after verification (fast-forward: `git push origin track-a:main`), switch Vercel and Render to `main`, deploy each once, check CI on github.com. (2026-10-24: both services deploy from `main`; `/health` OK; CI green at `193d1fc`.)

## 6. Soft launch

- [x] (Done 2026-11-03: deployed at `e27d913`, no placeholder remains; the billing TODO in `legal.ts` is tracked by the M10 line below.) Before deploying the privacy and terms pages (founder, 2026-11-03): resolve every TODO at the top of `phase0/client/src/lib/legal.ts`; the bracketed placeholders show on the live page until filled. Both pages are a draft reviewed by Claude chat, not legal advice; have a lawyer read them before the public opening (M10).
- [x] (Done 2026-11-03: founder backed up and migrated; production verified at 0021; `e27d913` deployed.) This deploy needed migrations 0020 and 0021 on production **before** Render deployed the code, or every sign-in fails on the missing column: `pnpm db:backup`, then `pnpm db:migrate`, then release. The migration also clears the device id from old analytics events, which cannot be undone except from the backup.
- [ ] **Before the public opening (M10), enable Gemini billing:** the Gemini API terms allow only Paid Services for users in the EEA, Switzerland or the UK, and production uses the free tier. For the cohort (founder, 2026-11-03) the Terms say Arcanis is not available there, and new sign-ups from those time zones are turned away in the browser (`shared/restricted-regions.ts`); do not invite anyone from those regions. When billing is on, delete both. Details are in `phase0/client/src/lib/legal.ts`. The same terms bar services likely to be used by under-18s, so keep marketing away from school-age audiences.
- [ ] **Make the backup promises true (the page is already live, so do this soon).** The privacy page says backups are kept for up to 12 months and then deleted, and that a restore deletes again anything already removed. Set a recurring calendar reminder to delete files older than 12 months from `D:\Arcanis-backups`. Keep the "Arcanis account deleted" emails in the support inbox: they are the list to re-apply after any restore. The backups hold every user's email, so encrypt that drive or folder (BitLocker or similar).
- [ ] Account deletion requests: run `pnpm account:delete schedule <email>` from `phase0/` when someone writes in. It emails them now, then at 15 and 7 days, and the server deletes on day 30. `status` and `cancel` are there too. For an account that belongs to someone under 18, back up, then use `now <email> --confirm`, because the Terms say it is closed. A record of each deletion goes to `support@arcanis.world`: keep those emails as your list to re-apply after a restore.
- [ ] Known gap (founder accepted): a browser that holds the old `arc_did` and is signed out on its first visit after this deploy loses that id, so its earlier free Spark record no longer matches by device. Only the browser signature still blocks a second claim from it.
- [x] (Done 2026-11-03: founder accepted on the admin account. The legal email is not needed: every existing account is the founder's own.) After that deploy, your own admin account hits the 18+ screen like every existing account: accept it, then check `/admin/metrics`. Then send `docs/legal-update-email.md` to the existing accounts yourself.
- [x] (Checked live by Claude 2026-11-03, read-only. The founder's own paste test of the previews is still open under M3.) After that deploy, check that an unknown address such as `https://arcanis.world/nope` returns a real 404, and that `/`, `/codex`, `/privacy`, a `/spell/<id>` link and a reload of `/create` still open. A share link must still preview in Discord.
- [x] (Done 2026-11-03 by the founder. The toast looked fine and stays. The check found a double ask for the name, fixed in v7.10; after that release, repeat sign-up and Share on a phone with a new email before inviting anyone.) On a real phone, on the deployed site, before inviting anyone (founder, 2026-11-01): sign up from the landing page with an example chip, confirm the Lab opens with that chip's element and category, forge the spell, move on, and complete the welcome dialog with the keyboard open. Check the "Your design is waiting" toast: in a fast automated run it sat over the dialog's button and its background looked see-through. Do not change the toast until this check is done.
- [ ] Invite a small cohort (10 to 30 people). Watch `/admin/metrics` and `pnpm cost-report --days 1` daily for a week: quota errors, refunds, 2c rate, moderation queue.
- [ ] Then open it up. Record the Gate 1a evaluation date (4 to 6 weeks after opening) in `PROGRESS.md`.

## Battle release (2026-12-22)

Do these in order. Battles are off until step 3, so steps 1 and 2 change nothing for players.

1. [ ] Founder: back up and migrate production. Migration 0022 only adds five new tables. The backup was taken and restore-checked on 2026-12-22 (16:36 UTC); if the migration runs on a later day, take a new one first. Still to do: `pnpm db:migrate`, and a copy of the backup off this laptop.
   ```
   cd D:\Arcanis\phase0
   git checkout phase-1b
   pnpm db:backup
   pnpm db:restore-check
   pnpm db:migrate
   ```
2. [ ] Founder: set `ORIGIN_SECRET` (one long random value) on Vercel, redeploy, then set the same value on Render. Point the cron-job.org ping at `https://arcanis-jpm1.onrender.com/health/ready`, every 10 minutes, with failure emails on.
3. [ ] Switch `FEATURES.battles` on by default, set the date in `client/src/lib/legal.ts`, merge `phase-1b` into `main`, wait for CI and both deploys.
4. [ ] Founder: on a real phone, with a new email: sign up, forge a spell, fight the first battle, save a deck, start an Open Brawl.

To close battles again: set `FEATURES.battles` to false and deploy. The tables can stay.

## Rollback

- Code: redeploy the previous commit on Render and Vercel.
- Data: `pnpm db:restore-check <backup>` proves a backup restores; a real restore is the same `mysql` load into the production database (stop the service first).
