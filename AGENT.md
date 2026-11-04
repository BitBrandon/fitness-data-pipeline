# Fitness Data Pipeline - Agent Context

## Project Overview

This project is evolving from a Hevy CSV pipeline into a personal AI-powered wellness platform.

The long-term goal is to collect fitness, activity, sleep, recovery and body metrics into a central store, then generate useful insights through an AI assistant.

The intended product may eventually become a mobile app or Android APK.

## Current MVP

Implemented:

- Ingest Hevy workout data from CSV and the Hevy API (API sync off by default: `HEVY_SYNC_ENABLED`).
- Ingest Fitbit Charge 6 data via the Google Health API: steps, calories, distance, active zone
  minutes, heart rate (avg/min/max/resting), sleep, HRV, SpO2, respiratory rate, weight.
- Process workouts with Python and pandas.
- Store results in SQLite (`src/storage/db.py`, path from `MONSTERFIT_DB_PATH`, kept outside OneDrive).
  The old Google Sheets spreadsheet is a read-only backup; `scripts/migrate_sheets_to_sqlite.py` copies it.
- Track:
  - workouts
  - weekly volume
  - exercise summaries
  - PRs
  - body weight
  - daily summaries
- Support multiple users through `user_id`.

Not yet implemented:

- Health Connect Android integration.
- Real AI wellness agent module.
- Mobile app.
- Duplicate prevention for all data uploads.

## Product Direction

The system should become a personal wellness assistant for Brandon and potentially his partner.

It should eventually centralize:

- Hevy strength workouts.
- Fitbit Charge 6 / Google Health / Health Connect data.
- Body weight.
- Sleep and recovery metrics.
- Nutrition data in the future.

The AI assistant should explain trends and recommendations in plain language, using metrics calculated by the code.

Important principle:

- Python computes facts.
- AI explains facts and suggests next steps.
- AI must not invent missing numbers.

## Architecture

- `src/api` - external API clients such as Hevy, Fitbit and Health Connect bridges.
- `src/etl` - data loading, cleaning, normalization and sync scripts.
- `src/storage` - SQLite database, repository helpers, legacy Google Sheets client.
- `src/analysis` - metric calculations and trend detection.
- `src/ai` - prompts and AI wellness assistant logic.
- `src/pipeline` - orchestration entrypoints.
- `docs` - local project context, roadmap and design notes.

## Key Files

- `docs/PROJECT_CONTEXT.md` - main local context and roadmap.
- `src/pipeline/run_pipeline.py` - current interactive pipeline.
- `src/etl/sync_hevy.py` - current Hevy CSV ETL.
- `src/etl/add_weight.py` - manual body weight input.
- `src/storage/db.py` - SQLite schema, upsert/read helpers.
- `src/storage/user_auth.py` - users with scrypt-hashed passwords.
- `src/storage/sheets_client.py` - legacy Google Sheets access (migration/backup only).
- `src/ai/wellness_agent.py` - future AI agent home.

## Rules

- Do not break existing CSV pipeline functionality.
- Keep every user-specific record tied to `user_id`.
- Prefer simple and readable Python.
- Keep functions modular.
- Avoid overengineering.
- Explain meaningful changes before applying them.
- Use SQLite as the database; go through `src/storage` so a later move (e.g. PostgreSQL) stays easy.

## Near-Term Priorities

1. Stabilize the current MVP.
2. Prevent duplicate uploads.
3. Move analysis out of ETL scripts.
4. Add structured AI insight generation.
5. Add Fitbit or Health Connect ingestion.
6. Prepare for a mobile app.

## Style

- Use snake_case.
- Keep functions small.
- Avoid unnecessary abstractions.
- Prefer clear data contracts over clever code.
