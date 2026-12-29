# 💰 365-Day Savings Challenge

Save **₹1 on Day 1, ₹2 on Day 2 … ₹365 on Day 365 = ₹66,795 in a year.**
One public link: friends join with just their name, track their own days, and
everyone sees the leaderboard to stay motivated.

## Features
- Join with name only — classic (₹1→₹365) or reverse (₹365→₹1), 1×/2×/5×/10×/custom
  multiplier, custom start date (default 1 Jan 2027), optional goal name
- Today card (Asia/Kolkata) with one-tap **Mark saved** + confetti
- All-365-days grid (filters, advance saving, private per-day notes)
- Progress, streaks, ahead/behind pace, missed-days catch-up, bonus saving
- Milestone + streak badges, monthly breakdown, cumulative growth chart, finish forecast
- Friends leaderboard (rank, saved, days, streak, %, Leader/Streak King/Most
  consistent badges, group total), auto-refreshes every 15 s
- Invite box with **Copy link / Copy invite (link included) / WhatsApp share**
- CSV export, copyable progress text, edit plan, reset, leave/delete
- Dark, mobile-first UI, Indian number formatting

## How joining / recovery works (no passwords)
Joining issues a private random **device key**, stored in the browser
(`localStorage`) and shown once as a **recovery key**. Only a SHA-256 hash is
kept on the server. All changes to a tracker require that key, so friends
can't edit each other's progress. On a new phone, paste the recovery key under
"Already joined on another phone?" to restore the same tracker. If the key is
lost and the browser data is cleared, that tracker can't be recovered (join
again with a new name) — the UI tells users to save the key.

## Run locally
```sh
npm install
npm start          # http://localhost:3000  (data in data/state.json)
npm test           # unit tests
npm run test:integration
```

## Deploy free on Render (like the Tambola game)
1. Push this folder to a GitHub repo (e.g. `savings-challenge`).
2. On [render.com](https://render.com): **New → Blueprint**, pick the repo.
   `render.yaml` creates a free Node web service (`savings-challenge`,
   Singapore, health check `/health`). Render allows only one active free
   database, so this app **shares the existing Tambola Postgres**: it uses its
   own `savings_state` table, separate from Tambola's `tambola_state` table.
3. When Render asks for `DATABASE_URL`, paste the **Internal Database URL** of
   the existing `tambola-db` (dashboard → tambola-db → Connect). Never share
   that URL publicly.
4. Apply, wait for deploy, open the `https://savings-challenge-….onrender.com`
   URL, join as yourself first, then send that link to friends.

### Free-tier caveats
- The free web service **spins down when idle** — first open after a break can
  take ~30–60 s to wake. Open it once before sharing on important days.
- **Free Postgres expires after ~30 days** on Render. Before it expires,
  upgrade the database (or export: everyone's CSV) — otherwise saved progress
  is lost. Upgrading the web service to Starter removes spin-down.
- State is one JSONB snapshot row (single instance) — plenty for a friends
  group; not designed for thousands of concurrent users.

## Tech
Node + Express, vanilla JS/CSS frontend (no build step), `pg` for Postgres
when `DATABASE_URL` is set, else a local JSON file. No API keys, no paid
services. Server-authoritative: leaderboard is public read; notes and keys are
never exposed.
