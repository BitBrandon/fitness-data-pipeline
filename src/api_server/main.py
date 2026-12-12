import asyncio
import logging
from logging.handlers import RotatingFileHandler
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.config import CORS_ORIGIN_REGEX, LOG_DIR, SYNC_INTERVAL_MINUTES

from src.api_server.auth import router as auth_router
from src.api_server.routes.activity import router as activity_router
from src.api_server.routes.heart_rate import router as heart_rate_router
from src.api_server.routes.sleep import router as sleep_router
from src.api_server.routes.sync import router as sync_router, _run_sync
from src.api_server.routes.ai import router as ai_router
from src.api_server.routes.weight import router as weight_router
from src.api_server.routes.workouts import router as workouts_router
from src.api_server.routes.training import router as training_router
from src.api_server.routes.nutrition import router as nutrition_router
from src.api_server.routes.finance import router as finance_router
from src.api_server.routes.pantry import router as pantry_router
from src.api_server.routes.admin import router as admin_router
from src.api_server.routes.extra import router as extra_router
from src.api_server.routes.feedback import router as feedback_router
from src.api_server.routes.summary import router as summary_router
from src.api_server.routes.debug import router as debug_router
from src.api_server.routes.health import router as health_router
from src.storage.db import init_db

_LOG_FORMAT = "%(asctime)s [%(levelname)s] %(name)s: %(message)s"
LOG_FILE = LOG_DIR / "app.log"
LOG_DIR.mkdir(parents=True, exist_ok=True)

logging.basicConfig(level=logging.INFO, format=_LOG_FORMAT)

_file_handler = RotatingFileHandler(LOG_FILE, maxBytes=2_000_000, backupCount=2, encoding="utf-8")
_file_handler.setFormatter(logging.Formatter(_LOG_FORMAT))
_file_handler.setLevel(logging.DEBUG)
logging.getLogger().addHandler(_file_handler)

logger = logging.getLogger(__name__)

SYNC_DAYS = 3  # re-fetch a few days: Fitbit keeps refining yesterday's data (sleep, resting HR)


async def _auto_sync_loop():
    """Sync all users every SYNC_INTERVAL_MINUTES minutes."""
    await asyncio.sleep(10)  # small delay at startup so the server is fully ready
    while True:
        try:
            from src.storage.user_auth import get_users
            users = get_users()
            logger.info("[auto-sync] Iniciando sync para %d usuario(s)...", len(users))
            loop = asyncio.get_running_loop()
            from src.api_server.routes.sync import _status
            for user in users:
                username = user.get("username", "").strip()
                if not username:
                    continue
                if _status.get(username, {}).get("state") == "running":
                    logger.info("[auto-sync] %s ya tiene un sync en curso, omitido.", username)
                    continue
                await loop.run_in_executor(None, _run_sync, username, SYNC_DAYS)
            logger.info("[auto-sync] Sync completado.")
        except Exception as e:
            logger.warning("[auto-sync] Error en sync: %s", e)

        await asyncio.sleep(SYNC_INTERVAL_MINUTES * 60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    task = asyncio.create_task(_auto_sync_loop())
    logger.info("Auto-sync programado cada %d min.", SYNC_INTERVAL_MINUTES)
    yield
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


app = FastAPI(title="Fitness API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    # localhost, home LAN, Tailscale and Vercel previews (see src/config.py)
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(activity_router)
app.include_router(heart_rate_router)
app.include_router(sleep_router)
app.include_router(weight_router)
app.include_router(workouts_router)
app.include_router(training_router)
app.include_router(nutrition_router)
app.include_router(finance_router)
app.include_router(pantry_router)
app.include_router(sync_router)
app.include_router(ai_router)
app.include_router(admin_router)
app.include_router(extra_router)
app.include_router(feedback_router)
app.include_router(summary_router)
app.include_router(debug_router)
app.include_router(health_router)


@app.get("/health")
def health():
    return {"status": "ok"}
