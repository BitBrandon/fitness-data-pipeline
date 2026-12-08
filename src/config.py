"""Paths and settings shared by the whole app.

Everything comes from environment variables (loaded from .env) so the same code runs on the
Windows PC and inside Docker on the home server. Relative paths are resolved from the
project root, not from the current directory.
"""

import os
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


def _path(env_name: str, default: str) -> Path:
    value = Path(os.getenv(env_name, default))
    return value if value.is_absolute() else PROJECT_ROOT / value


# SQLite file. Keep it OUTSIDE OneDrive: syncing a live database can corrupt it.
DB_PATH = _path("MONSTERFIT_DB_PATH", str(Path.home() / "MonsterFit" / "monsterfit.db"))

# Google OAuth token written by `python -m src.api.google_fit_client` (first login).
GOOGLE_TOKEN_FILE = _path("GOOGLE_TOKEN_FILE", "token_google_fit.json")

LOG_DIR = _path("MONSTERFIT_LOG_DIR", "logs")

# Browser origins allowed to call the API: localhost, home LAN, Tailscale (100.64.0.0/10
# addresses and *.ts.net names) and Vercel previews. Override with MONSTERFIT_CORS_REGEX.
CORS_ORIGIN_REGEX = os.getenv(
    "MONSTERFIT_CORS_REGEX",
    r"^(https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|100\.\d+\.\d+\.\d+|[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net)(:\d+)?"
    r"|https://[a-z0-9-]+\.vercel\.app)$",
)

SYNC_INTERVAL_MINUTES = int(os.getenv("SYNC_INTERVAL_MINUTES", "15"))
