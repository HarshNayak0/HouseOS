# Handover for a new Claude Code session

Last updated 2026-12-11. Read this after `CLAUDE.md` and `SPEC.md`. It sums up the long first session (2026-11-22 → 2026-12-07) so a new session can pick up without the old chat.

## The project

- **Veedu**: a household PWA for Harsh and Prerna, shown as a 3D Kerala house. Repo `HarshNayak0/HouseOS`, live at https://veeduos.vercel.app (Vercel Hobby, auto-deploys from `main`).
- **Stack**: Next.js 16 + TypeScript + Tailwind 4, React Three Fiber scene, Supabase (Postgres + RLS, Google auth, Realtime, Storage, `pg_cron`, Edge Functions `notify`, `calendar`, `recipes`, `vault`), Gemini free tier for recipe structuring only.
- **Status**: every phase in `SPEC.md` §7 (0–8) is built. Since then the work has been features and polish that Harsh asks for. `docs/PLAN.md` has the phase plan; `docs/DECISIONS.md` has every decision with the date and reason.

## How Harsh likes to work

- Show designs, mockups or a plan **before** coding when the change is visual or big ("show me designs before coding", "brainstorm and plan… always account for efficiency"). In brainstorming mode, don't write code.
- Batch small fixes, keep sessions short, and skip screenshots when he'll check on his phone. The last session used up a lot of his daily limit because it ran so long.
- End each piece of work with: commit → push to `main` → numbered steps for anything he has to do (for example, running a migration) → how to test on his phone.
- **Migrations**: the original database has no migration history. Harsh runs each new file in `supabase/migrations/` by hand in **Supabase → SQL Editor → New query**. Make migrations idempotent. (Couples' copies use `supabase db push`, see the `veedu-new-couple` skill.)
- Don't spawn subagents unless he asks. Never put secrets in code or chat. Times are stored in UTC and shown in America/Toronto.

## Checks before pushing

- Lint, typecheck and unit tests: `npm run check`
- Database tests: `npm run test:db` (tests in `tests/db/*.test.sql`)
- End-to-end: `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e`. The accessibility test needs buttons at least 38 px tall on `/kitchen`.
- CI (GitHub Actions) runs lint, typecheck, unit and e2e tests, and deploys the Edge Functions.
- The old session's local mock harness lived in a scratchpad that is now gone. If you rebuild something like it with an auth bypass in `src/proxy.ts`, make sure the bypass is removed before committing.

## What was built (beyond the original spec)

- **Quick add (+)**: floating button over the house → Grocery / Task / Note.
- **Task reminders**: high priority twice a day, medium once a day (with the morning digest), sent only to the person who created the task.
- **Trips (backyard)**: city, beach, cottage and event trip types, packing by trip length, separate lists for each person plus a shared list ("confident/cozy" for Harsh), editable name and dates. Goals were parked for later.
- **Chores → learning gauges** in the wash area and kitchen: round gauges pinned to their objects (laundry, dishes, trash, bedsheets, vacuum, mop, bathroom, fridge clean-out), with effects as each chore comes due. No nudges. Capsule buttons with the chore's name (design B). The `log_chore` RPC learns each interval.
- **Homey touches**: brass nameplate "Harsh & Prerna", chappals, jasmine vine with a close-up button, photos on the living-room wall facing the backyard (photo-frame button, zoom), festivals and seasons, soft sounds and haptics (each can be turned off in Settings), panels that match the time of day (morning/day/dusk/night looks), coastline background, a 3-second intro through the clouds (peach at dusk; the original pacing, kept stutter-proof), and free orbit around the house until it's opened.
- **Date ideas**: GTA ideas seeded (Nathan Phillips skate, holiday market crawl, Therma Whitby spa, cherry blossoms, kayaking, AGO evenings, cocktail night, …); Schedule and We did it open under the idea.
- **Buttons**: underlined text links became soft filled buttons (`src/panels/ui.tsx`: `linkBtn`, `smallBtn`, `dangerBtn`, …).
- **Recipes**: Instagram links plus **screenshot import** (Harsh can't copy Instagram captions). Video transcription was dropped.
- **Fridge tablet** (last feature, commit `2e667ae`): an iPad on the fridge signs in as a limited "fridge" member through a 6-digit code (Settings → Fridge tablet). It sees only the living room, kitchen, office and wash area, and the database enforces this (restrictive RLS, `is_fridge()`). Migration `20261212000000_fridge_tablet.sql`. When someone logs a chore or ticks a task on the tablet, it asks "Who did it?".
- **Couples business**: the code can be reused for other couples. `scripts/new-couple.mjs`, `instances/`, and the `veedu-new-couple` skill in `.claude/skills/` cover building and looking after a copy for someone else.
- **Claude plugins**: Context7 is configured (it sometimes fails to connect through the proxy). TypeScript LSP was dropped because it needed an environment setup script.

## Open items and next steps

1. **Fridge tablet not confirmed yet.** Harsh was given these steps on 2026-12-05 and hasn't said whether they worked: run the fridge migration, turn on **Allow anonymous sign-ins** in Supabase Auth, add the app to the iPad Home Screen, link the tablet with a code, and set up Guided Access. Ask how it went.
2. **Voice input (idea, not built).** On 2026-12-07 Harsh asked how to add things by voice on his iPhone.
   - **Calendar**: done without code. Siri or an Apple Shortcut ("Veedu event": Ask for Input ×2 → Adjust Date +1h → Add New Event to his Google calendar) writes to Google Calendar, and Veedu syncs it.
   - **Groceries and tasks**: proposed but **not built**: a "voice inbox" endpoint with a personal token for each person (made and revoked in Settings), splitting the phrase with plain rules and no AI, called from a "Veedu grocery" / "Veedu task" Shortcut. Waiting for his go-ahead.
3. **Parked ideas**: backyard Goals section; skipped homey ideas (brass lamp, fridge display, "on this day" memory, Sunday at home, handwritten sticky notes, visitor-safe display).

## Accounts (no secrets here)

- **Supabase** project ref `zdqiagmbyhfzofqauclj`. Google OAuth consent screen is **In production** (a Testing consent screen would make refresh tokens expire every 7 days).
- **Vercel** project serves `veeduos.vercel.app` (Harsh kept the `.vercel.app` domain to stay free).
- **GitHub Actions** has the keep-alive, backup and Edge Function deploy workflows. Secrets live in GitHub, Vercel and Supabase, never in the repo.
