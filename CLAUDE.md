# Monster App (GitHub: monster-app; local folder: fitness-data-pipeline)

Monster App holds several modules: **Monster Fit** (below) and **Monster Finanzas** (`src/finance/`, `/finanzas`).

## Monster Fit

Personal health & training dashboard for a couple of users (the owner and their partner). Python FastAPI backend + SQLite, Next.js frontend. Data from a Fitbit Charge 6 through the **Google Health API v4**, plus the app's own workout log (Hevy is no longer used). Part of the owner's home server plan: see the `homelab` repo (`servicios/monster-fit/`).

The owner writes in Spanish; UI text and user-facing messages are in Spanish, code and comments in English.

## Run

- Windows dev: `start.ps1` (backend :8001 with reload, frontend :3000). `restart-backend.ps1` restarts only the backend.
- Create a user / change a password: `python -m scripts.create_user <username>`.
- Home server: `docker compose up -d --build` (see `compose.yaml`; data in `./data-server`).
- Tests: `venv\Scripts\python -m unittest discover -s tests` · syntax check: `python -m compileall -q src tests scripts`.
- First Google login (opens a browser): `python -m src.api.google_fit_client`. On the headless server, log in on a PC and copy the token file into `data-server/`.

## Layout

- `src/config.py` — every path/setting comes from env vars (.env). Relative paths resolve from the project root, never from the cwd.
- `src/api_server/` — FastAPI app (`main.py`), JWT auth, one router per data type, `/debug/*` (diagnostics for the logged-in user).
- `src/api/` — external clients: `google_fit_client.py` (Google Health v4, despite the legacy name), `llm_client.py` (Groq via the OpenAI SDK).
- `src/etl/` — fetch → normalize → store. `sync_google_fit.py` (watch), `add_weight.py`.
- `src/training/` — the app's own training log (replaces Hevy): `catalog.py` (Spanish exercise catalog with stable ids + old Hevy name map), `service.py` (validation; rebuilds the flat `workouts` table and derived tables after every change). API in `src/api_server/routes/training.py` (`/training/...`).
- `src/nutrition/` — meal log: `service.py` (validation, day view, totals), `foods.py` (Open Food Facts: search-a-licious for text, v2 API for barcodes; packaged products only), `my_foods` (saved dishes) + `recent()` + `repeat_entry()` + `weekly()` in `service.py`; `generic.py` (~115 common foods written by hand, per 100 g + weight of one unit, so "huevo frito × 2" works; search puts them first; the data test checks calories against macros). `src/api/claude_vision.py` estimates foods from a meal photo (Claude API; only if `ANTHROPIC_API_KEY` is set). API in `routes/nutrition.py` (`/nutrition/...`).
- Frontend: `/` is the **Monster App** home (module picker); Monster Fit lives under `/dashboard`, `/workouts`, `/meals`... The entry animation is a provider in the root layout.
- `src/finance/` — **Monster Finanzas**: `service.py` (accounts, categories, movements, subscriptions, goals, dashboard; signed euros, "traspaso" never counts as spending), `importer.py` (bank statement CSV/.xlsx → movements, dedup by hash). Data is per **household** (`fin_members`), shared by the couple; link users with `scripts/finance_household.py`. API `/finance/...`, frontend under `/finanzas` with its own shell (`components/finance/`).
- `src/pantry/` — **Lista de la compra + despensa** (one table `pantry_items`: quantity at home, minimum, on the list / to buy / ticked). Same household as Finanzas. `consume()` logs a meal entry (source `despensa`) and subtracts stock: the link between the shopping list and Monster Fit's meals. API `/pantry/...`, page `/compra`.
- `src/storage/db.py` — SQLite schema in the `TABLES` dict (columns + primary key); new columns are added automatically by `init_db()`. `repositories.py` keeps Sheets-era function names. `sheets_client.py` is legacy (only for `scripts/migrate_sheets_to_sqlite.py`).
- `src/ai/wellness_agent.py` — builds a text summary of the user's last 7 days and asks the LLM.
- `frontend/` — Next.js 16 (read `frontend/AGENTS.md`: this Next version has breaking changes). `lib/api.ts` calls the API on port 8001 of the same host the page was opened from.

## Rules

- Every user-specific row carries `user_id` (= lowercase username).
- Python computes the numbers; the AI only explains them and must not invent figures. Exception: meal photos, where the AI *estimates* foods and grams — the app always shows the estimate for the user to review before saving.
- Go through `src/storage` for all DB access.
- Secrets only in `.env` (template: `.env.example`). The GitHub repo is **public**: never commit `.env`, tokens, `credentials.json`, the database or personal exports (`data/*.csv` is ignored).
- The SQLite file must live outside OneDrive (syncing a live DB corrupts it).
- Fail closed: the API refuses to start without `JWT_SECRET_KEY`.
- Background code must never open a browser (`get_credentials()` is non-interactive unless asked).

## Gotchas

- Google Health API: Fitbit keeps refining recent days (sleep, resting HR), so each sync re-fetches the last 3 days and upserts.
- **Workouts: sessions + sets are the source of truth** (`workout_sessions`, `workout_sets`). The flat `workouts` table and `exercise_summary`/`prs`/`weekly_volume` are regenerated from them by `service.rebuild_workout_tables()`: never write to them directly.
- Hevy was removed on 2026-12-09 (no API, webhook or env vars left). Its history was migrated once with `scripts/migrate_hevy_history.py` (the old table held every workout twice: CSV in English/local time + API in Spanish/UTC); keep the script only as a record.
- The flat `workouts` table keeps the old date format `"%d %b %Y, %H:%M"` (English months) because `training_analysis.py` and the frontend parse it; `service.legacy_date()` writes it.
- The legacy Fitbit Web API and Google Fit REST API are dead/deprecated: don't use them.

## Roadmap

See `docs/PROJECT_CONTEXT.md`.
