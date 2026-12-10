# Project Context

## Summary

Monster Fit is a personal wellness dashboard: it centralizes training, activity, sleep, recovery and body metrics for one or two users and uses AI to explain the trends. It started as a Hevy CSV → Google Sheets script and is now a FastAPI + SQLite + Next.js app headed for a home server.

## Current state (2026-12)

Working:

- Google Health API v4 sync (Fitbit Charge 6): activity, heart rate, sleep, HRV / SpO2 / respiratory rate, weight. Auto-sync every 15 min, re-fetching the last 3 days.
- Own workout log (replaced Hevy): routines, live workout screen, history with edit/delete. Hevy history imported once.
- Derived training tables: exercise summary, PRs, weekly volume (rebuilt from sessions + sets).
- Web app (Next.js): dashboard, sleep, activity, heart rate, workouts, body, debug page, sync progress, settings, light/dark themes.
- AI coach (Groq): weekly insights and chat over the last 7 days of data.
- JWT login, scrypt password hashes, multi-user via `user_id`.
- Docker Compose files for the home server (not built yet).

Removed / legacy:

- Google Sheets is only a read-only backup; `scripts/migrate_sheets_to_sqlite.py` copied it.
- Fitbit Web API and Google Fit REST API: deprecated/shut down — not used.

## Product direction

A personal coach that reads your data and answers: how did training go this week, is my weight trending, am I recovering, did poor sleep affect my workouts, what should I watch next week. Tone: useful, direct, supportive. Compute facts in Python, let the AI explain them.

## Vision: Monster App (decided 2026-12-09)

Monster Fit becomes one module of a bigger personal app, **Monster App**: a home screen to pick a module, with an entry animation into each one. Planned modules (ideas, in rough order):

- **Monster Fit** — this app (watch data, workout log, weight, AI coach) + a new **meals** section: photo of a meal → AI estimates foods and calories, food log, calories vs weight trend.
- **Monster Finanzas** — the household spreadsheet, but better: balances, spending, savings, monthly subscriptions (fixed monthly cost), loans. Manual entry first; bank connections not required.
- **Lista de la compra** — a simple shared shopping list.

Current priority: (1) the Monster App home screen and the entry animation into Monster Fit, (2) a visual redesign of Monster Fit, (3) meals with photo + AI.

Progress (2026-12-09):
- [x] Monster App home at `/` with the card-expands-to-screen entry animation (`components/launcher/ModuleTransition.tsx`); "Rojo" theme; Lucide icons; toasts.
- [x] Meals v1 (`/meals`): log per meal (desayuno, comida, merienda, cena, picoteo), product search and barcodes via Open Food Facts, manual entry, daily goal ring and macros, 30-day calories vs weight chart.
- [ ] Meal photo analysis: done in code (`src/api/claude_vision.py`, Claude Opus 5.5 vision + structured output) but off until `ANTHROPIC_API_KEY` is set.
- [ ] Next: more Monster Fit redesign (other pages), meals in the AI coach summary.
- [ ] Monster Fit for the partner: she will have an **Oura** ring → Oura API (incl. cycle tracking) as a second data source, once there is a ring to test with.

Monster Finanzas decisions (2026-12-09):
- Shared by the couple: data belongs to a **household** (both members see everything); each movement records who paid.
- Movements by hand + **bank statement import** (CSV/Excel from any bank, user maps the columns, duplicates skipped).
- Editable categories with optional monthly budget; subscriptions (name, amount, frequency, next date → fixed monthly cost); savings goals with progress bar.
- Home: total balance, this month's spending vs last month, fixed monthly cost, this month's savings. Subtle hover animations (liquid progress bars, chart line that redraws).
- Later: loans (outstanding capital, instalment, interest, end date); AI comments on spending (pending: keep money data local for now).
- [x] Meals v2 (2026-12-10): common foods table (~115) + counting by units; "Míos" tab (saved dishes + recents, repeat with N portions); barcode scan from a phone photo (`@zxing/library`; live camera needs https); weekly summary card.
- Decided to postpone: AI photo analysis (January, needs the Claude API key), AI coach with meals (with the API), loans in Finanzas, push notifications (needs the server).
- [x] Lista de la compra + despensa (2026-12-10): shopping list that is also a pantry inventory. Tick in the shop → "Terminar compra" adds to stock; below the minimum → back on the list; eating something from the pantry in Comidas logs it with its calories and takes it out of stock.
- [x] Monster Finanzas v1 (2026-12-09): household, accounts, categories + budgets, movements, statement import, subscriptions, goals, dashboard with liquid bars and redrawing charts.


1. **Own training log (replaces Hevy)** — decided 2026-12-09. Like Hevy, inside Monster Fit: start an empty workout (timer running, add exercises and sets on the fly) or start from a routine (template); "last time" values per exercise; rest timer; set types weight×reps, reps, time, cardio; Spanish exercise catalog + custom exercises; in-progress workout kept on the phone so a lost connection loses nothing.
   - [x] Phase 1 — backend: tables, catalog, `/training` API, Hevy history migrated (91 sessions after removing 45 duplicates).
   - [x] Phase 2 — "Entrenar" screen (mobile first): `frontend/app/workouts/entrenar`, state in `lib/training.ts` (localStorage + pending queue).
   - [x] Phase 3 — routines (Rutinas tab + `frontend/app/workouts/rutinas/[id]`), start from a routine, session history with edit / delete / save as routine.
   - [x] Phase 4 — Hevy removed: API client, sync, webhook, env vars, CLI pipeline (users now via `scripts/create_user.py`).
2. **Move to the home server** — build and test the Docker setup, Tailscale access, nightly DB backups (homelab plan, phase 5).
3. **Better analysis** — weekly weight trend, training consistency, recovery signals (sleep + resting HR + HRV) as structured metrics before the AI call; store AI outputs.
4. **Push instead of polling** — Google Health API subscriptions (notifications) instead of syncing every 15 min.
5. **Schema migrations** — consider SQLModel + Alembic if the schema keeps growing.
6. **Mobile** — the web app already works on the phone over Tailscale; an Android app (Health Connect) only if it adds real value.
7. **Nutrition** — later.

## Known risks

- Single SQLite file: back it up (planned: nightly restic/Backrest on the server).
- Google Health Python ecosystem is young (official client 0.1.x); the app calls the REST API directly with `requests`.
- In-memory sync status is lost on restart (harmless).
