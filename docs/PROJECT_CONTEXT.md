# Project Context

## Summary

Monster Fit is a personal wellness dashboard: it centralizes training, activity, sleep, recovery and body metrics for one or two users and uses AI to explain the trends. It started as a Hevy CSV → Google Sheets script and is now a FastAPI + SQLite + Next.js app headed for a home server.

## Current state (2026-12)

Working:

- Google Health API v4 sync (Fitbit Charge 6): activity, heart rate, sleep, HRV / SpO2 / respiratory rate, weight. Auto-sync every 15 min, re-fetching the last 3 days.
- Hevy: API sync (needs Hevy Pro, off by default), webhook on workout completion, legacy CSV pipeline.
- Derived training tables: exercise summary, PRs, weekly volume, daily summary.
- Web app (Next.js): dashboard, sleep, activity, heart rate, workouts, body, debug page, sync progress, settings, light/dark themes.
- AI coach (Groq): weekly insights and chat over the last 7 days of data.
- JWT login, scrypt password hashes, multi-user via `user_id`.
- Docker Compose files for the home server (not built yet).

Removed / legacy:

- Google Sheets is only a read-only backup; `scripts/migrate_sheets_to_sqlite.py` copied it.
- Fitbit Web API and Google Fit REST API: deprecated/shut down — not used.

## Product direction

A personal coach that reads your data and answers: how did training go this week, is my weight trending, am I recovering, did poor sleep affect my workouts, what should I watch next week. Tone: useful, direct, supportive. Compute facts in Python, let the AI explain them.

## Roadmap

1. **Move to the home server** — build and test the Docker setup, Tailscale access, nightly DB backups (homelab plan, phase 5).
2. **Hevy webhook in production** — public URL via Tailscale Funnel / Cloudflare Tunnel.
3. **Better analysis** — weekly weight trend, training consistency, recovery signals (sleep + resting HR + HRV) as structured metrics before the AI call; store AI outputs.
4. **Push instead of polling** — Google Health API subscriptions (notifications) instead of syncing every 15 min.
5. **Schema migrations** — consider SQLModel + Alembic if the schema keeps growing.
6. **Mobile** — the web app already works on the phone over Tailscale; an Android app (Health Connect) only if it adds real value.
7. **Nutrition** — later.

## Known risks

- Single SQLite file: back it up (planned: nightly restic/Backrest on the server).
- Google Health Python ecosystem is young (official client 0.1.x); the app calls the REST API directly with `requests`.
- In-memory sync status is lost on restart (harmless).
