# Setup

## 1. Secrets

Copy `.env.example` to `.env` and fill it in. Required:

- `JWT_SECRET_KEY` — the API refuses to start without it. Generate one:
  `python -c "import secrets; print(secrets.token_urlsafe(48))"`
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — OAuth client (Desktop app) from Google Cloud Console with the Google Health API enabled.
- `MONSTERFIT_DB_PATH` — outside OneDrive.

Optional: `HEVY_API_KEY` + `HEVY_SYNC_ENABLED=true` (needs Hevy Pro), `HEVY_WEBHOOK_SECRET`, `GROQ_API_KEY` for the AI coach.

## 2. Local (Windows)

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd frontend; npm install; cd ..
```

First Google login (opens the browser, saves `token_google_fit.json`):

```powershell
python -m src.api.google_fit_client
```

Start everything with `.\start.ps1`: backend on http://localhost:8001, web on http://localhost:3000.

Create a user the first time with the interactive pipeline (`python -m src.pipeline.run_pipeline`), which asks to create it.

## 3. Home server (Docker)

On the server, from the repo folder:

```bash
cp .env.example .env    # fill it in
mkdir -p data-server
# copy from the PC: the database → data-server/monsterfit.db
#                   token_google_fit.json → data-server/token_google_fit.json
docker compose up -d --build
```

Inside the container the database, Google token and logs live in `/data` (= `./data-server`), so rebuilding never loses them. The `MONSTERFIT_DB_PATH` of `.env` is ignored there.

Open `http://<server>:3000` over Tailscale. The browser calls the API on port 8001 of the same host.

**Google login on a headless server:** the browser login can't run there. Log in on the PC (`python -m src.api.google_fit_client`) and copy the token file. The server refreshes it on its own afterwards.

**Hevy webhook:** needs a public HTTPS URL (Tailscale Funnel or Cloudflare Tunnel → port 8001). In Hevy, set the URL `https://<public-url>/webhooks/hevy` and the header `Authorization: Bearer <HEVY_WEBHOOK_SECRET>`.

> The Docker files have not been built yet (no Docker on the Windows PC). Test them on the server in phase 5 of the homelab plan.

## 4. Checks

```powershell
python -m compileall -q src tests scripts
python -m unittest discover -s tests
```
