# Prompt for the next session (written 2026-11-03, after the legal release)

Paste everything below the line into a new Claude Code session opened in `D:\Arcanis`.

---

Read, in this order: `PROGRESS.md` (the Snapshot, "State at the end of 2026-11-03" and the 2026-11-03 session log rows), Track M and the gate at the top of `docs/tasks.md`, Section 6 of `docs/launch_checklist.md`, the comment at the top of `phase0/client/src/lib/legal.ts`, then `CLAUDE.md`. Do not re-audit the repo; trust those files, and check the repo where they disagree. Work on branch `track-a`.

Where we are: Arcanis Phase 1a (the creation soft launch) is live. Client: https://arcanis.world (Vercel). API: https://arcanis-jpm1.onrender.com (Render), kept awake by cron-job.org. `origin/main` and `origin/track-a` are at `e27d913`, CI is green, and both services deploy from `main`. Local `track-a` is one docs commit ahead (`2f455a7`, not pushed). Production is at migration 0021 on the founder-owned TiDB cluster. Master Doc v7.10, Phase Plan v2.5, Build Plan v2.9. More uncommitted handover edits sit on `track-a`: `PROGRESS.md`, `docs/tasks.md`, `docs/launch_checklist.md`, `docs/status_report.md`, this prompt and the new `docs/cohort_invite.md`. Show me `git status` and propose one docs commit; commit after my yes. Docs do not need a release to `main` unless I ask.

Deployed on 2026-11-03:
- Privacy and terms pages. Arcanis is 18+: a required box, enforced on the server, and existing accounts must accept it before anything else.
- The device cookie is now `arc_device`, set only on emailed sign-in calls, anti-abuse only, never in analytics. Invite codes and channels are not stored on the device.
- A daily job (`server/retention.ts`) and account deletion (`pnpm account:delete`: emails at 30, 15 and 7 days, deletes on day 30).
- Share buttons (M5), a funnel and channel table on `/admin/metrics` (M6), Forge as the one word for creating a spell.
- A sign-up block by browser time zone and a Terms line for the EEA, Switzerland and the UK, because Gemini's terms allow only Paid Services there and we are on the free tier.

Checked live, read-only: routes, real 404s, bot previews and share images, no device cookie while browsing. I have accepted the 18+ screen on my admin account. The legal email is not needed, because every existing account is mine. Not yet tried with a real session: the sign-up box, the share buttons, a real deletion email.

My next steps, in order. Ask me which are done before assuming:
1. Release the onboarding fix (Master Doc v7.10), uncommitted on `track-a`, after my yes. The paste test and first phone check are done.
2. Repeat sign-up and Share on a phone with a new email.
3. Invite the cohort (M8), only after 1 and 2 pass, with the text in `docs/cohort_invite.md`: adults only, no one from the EEA, Switzerland or the UK, every link tagged. Watch `/admin/metrics`, `/admin/feedback` and the cost report daily for a week.
4. Plan M7 (weekly challenge) with me: theme cadence, reward (never Spark), start date.

Before the public opening (M10): turn on Gemini billing, then remove `shared/restricted-regions.ts` and the Terms line and rewrite the Google wording; have a lawyer read the legal pages; ask Claude chat about the 30-day wait on deletion.

Open items that are mine, on the checklist: delete backups older than 12 months on a recurring reminder, encrypt the backup drive or folder, keep the "Arcanis account deleted" emails, and set `BREVO_FROM` on Render to an `arcanis.world` address if I have authenticated the domain in Brevo. Sending from `support@arcanis.world` in Gmail now works. I am planning when and what to post with Claude chat, and I have made more videos, so do not render videos unless I ask. Videos rendered earlier may still show the old "Research Spell" button.

Small known issue, left on purpose: blocked visitors still see "Claim your free Spark" above the region message. It goes away when billing is on.

Decisions already made, do not reopen them:
- The GitHub repo is public. Two testers' email addresses remain in the git history on `origin/main`. Git history is not being rewritten. Never write anyone's personal email into a committed file.
- Run `pnpm cost-report --days 7` only after the cohort has used the site for a week.
- The device cookie stays when someone signs out, so signing out cannot reset the once-per-device free Spark. Claude chat asked for it to be expired; I kept it this way.

My gate: marketing and the Phase 1a launch come first. Until Track M in `docs/tasks.md` is done, do no other work (no battles, no `track-b`, no features outside Track M) except fixing bugs on the live site. If something else seems urgent, ask me. M0 stays benched.

Wording to know: I call this soft launch "Phase 0" and the battle release "Phase 1". The docs call them Phase 1a and Phase 1b. The battle work sits on branch `track-b` (local only); leave it alone. When it is rebased, its docs become v7.11 and v2.10 and its migration becomes 0022.

Hard rules:
- No live provider calls (LLM, image, moderation, email) without my permission in this session. See CLAUDE.md Engineering rules. `pnpm account:delete schedule` sends a real email. Tests with fake providers are fine. The auto-mode classifier can block Claude from live calls and production changes even with my permission; when that happens, give me the exact `!` command to run myself.
- `pnpm dev` uses the production database unless `DATABASE_URL` is set to the `TEST_DATABASE_URL` value. Use the test database for anything local, and start a dev server only when I ask. To test signed-in screens without one, build the client and drive it against a fake local API.
- Back up (`pnpm db:backup`) before any production migration or production data change. A migration the code depends on goes on production before the code.
- A new client route must also go in `SPA_ROUTES` (`scripts/vercel-config.mjs`), or it returns 404 on the live site.
- Never use em dashes anywhere.
- This machine is low on memory. Run `node_modules/.bin/tsc` and `node_modules/.bin/vitest` directly, not through pnpm, and not alongside other heavy work. The full suite takes about 14 minutes.
- The word "Tower" must not appear in client source (a test enforces it).
- There is no `gh` CLI on this machine.
- Refinement stays off (`FEATURES.refinement`).
- Release flow: commit on `track-a`, and fast-forward `main` (`git push origin track-a:main`) only after my yes.

Before doing anything, tell me in a few lines what you understand the current state, the gate and the next step to be, and ask only about real decisions.
