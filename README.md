# Monster App

Personal self-hosted app with modules: **Monster Fit** (health, workouts, meals) and **Monster Finanzas** (household money: accounts, statement import, subscriptions, savings goals).

## Monster Fit

Personal health and training dashboard. It pulls data from a **Fitbit Charge 6** (through the Google Health API), has its **own workout log** (like Hevy), stores everything in SQLite and shows it in a web app with charts and an AI coach that explains the trends.

Built for personal use by one or two people, self-hosted on a home server.

## What it does

- **Watch data** (Google Health API v4): steps, calories, distance, active zone minutes, heart rate (average, min, max, resting), sleep and sleep stages, HRV, SpO2, respiratory rate, weight. Synced automatically every 15 minutes.
- **Workout log**: start an empty workout or one from a routine, log sets on the fly (kg × reps, reps, time, cardio) with "last time" values and a rest timer. Spanish exercise catalog plus your own exercises. Works on the phone; a workout in progress survives a lost connection.
- **Training stats**: volume, weekly volume, personal records and progress per exercise. History imported once from Hevy.
- **Manual weight** logging.
- **AI coach**: a weekly summary and a chat that answers questions about your own data. The numbers are computed in Python; the AI only explains them.
- Multi-user: every row is tied to a `user_id`.

## Stack

| Part | Tech |
|---|---|
| Backend | Python 3.13, FastAPI, pandas, SQLite |
| Frontend | Next.js 16, React 19, Tailwind CSS 4, Recharts |
| AI | Groq (Llama 3.3 70B) through the OpenAI-compatible API |
| Deploy | Docker Compose on a home Ubuntu server, reached over Tailscale |

## Quick start

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd frontend; npm install; cd ..
copy .env.example .env        # fill it in
python -m src.api.google_fit_client   # first Google login
.\start.ps1
```

Full guide (local and Docker): [docs/SETUP.md](docs/SETUP.md). Project context and roadmap: [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md).

## Layout

```text
src/
  config.py      settings and paths (from .env)
  api_server/    FastAPI app, auth, routes
  api/           Google Health and LLM clients
  training/      workout log: exercise catalog, sessions, routines
  etl/           sync jobs: fetch → normalize → store
  storage/       SQLite schema and helpers
  analysis/      training metrics
  ai/            wellness coach
frontend/        Next.js web app
scripts/         tools: create a user, one-off migrations (Sheets → SQLite, Hevy history)
tests/           unit tests
```
