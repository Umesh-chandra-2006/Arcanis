# Prompt for the next session (written 2026-12-22)

Paste everything below the line into a new Claude Code session opened in `D:\Arcanis`.

---

Read `PROGRESS.md` (Snapshot and "Exact next step"), then "Battle release" in `docs/launch_checklist.md`, then `CLAUDE.md`.

Where we are: Arcanis is live at https://arcanis.world with spell creation. I decided on 2026-12-22 to launch with battles. Battles are finished on branch `phase-1b` and switched off. They go live after migration 0022 runs on production. The production backup was taken and restore-checked on 2026-12-22 (16:36 UTC, in `D:\Arcanis-backups`).

Ask me which of these are done, then do the next one:
1. Migration 0022 on production (mine, unless I tell you to run it; if it is a later day than the backup, back up again first), and a copy of the backup off this laptop (mine).
2. `ORIGIN_SECRET` on Vercel then Render, and the uptime ping on `/health/ready` (mine).
3. Switch battles on, merge `phase-1b` into `main`, check the live site (yours, after my yes).
4. My phone check, then the cohort (M8, `docs/cohort_invite.md`).

`PROJECT_STATUS.md` (on this laptop only, never commit it: the repo is public) has the full task list and audit.

Questions waiting for my answer are marked "confirm" and "Open for the founder" at the top of the Master Doc (v7.11).

Already decided, do not reopen: the free Spark rules stay as they are; refinement stays off; the GitHub repo is public and its history is not rewritten; never write anyone's personal email into a committed file; the device cookie stays when someone signs out. Billing, the legal review and the region block come before the public opening (M10).
