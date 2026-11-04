import logging
import os
import time

from fastapi import APIRouter, BackgroundTasks, Depends

from src.api_server.deps import get_current_user

router = APIRouter(prefix="/sync", tags=["sync"])
logger = logging.getLogger(__name__)

# In-memory per-user sync state
_status: dict[str, dict] = {}


def _set(username: str, **kwargs):
    _status.setdefault(username, {}).update(kwargs)


def _hevy_enabled() -> bool:
    # Hevy API needs a paid subscription — off unless explicitly enabled
    return os.getenv("HEVY_SYNC_ENABLED", "false").lower() == "true"


def _run_sync(username: str, days: int):
    _set(username, state="running", pct=0, step="Iniciando...", error=None,
         started_at=time.time(), details={})

    try:
        from src.etl.sync_google_fit import sync_google_health

        details = sync_google_health(
            username, days,
            progress=lambda pct, step: _set(username, pct=pct, step=step),
        )

        if _hevy_enabled():
            _set(username, pct=90, step="Sincronizando entrenos (Hevy API)...")
            try:
                from src.etl.hevy_api_sync import sync_all_hevy
                from src.storage.user_auth import get_user_hevy_api_key
                api_key = get_user_hevy_api_key(username) or os.getenv("HEVY_API_KEY", "")
                if api_key:
                    counts = sync_all_hevy(user_id=username, api_key=api_key)
                    details["workouts"] = {"new": counts.get("workouts", 0)}
                else:
                    details["workouts"] = {"skipped": "no api key"}
            except Exception as e:
                logger.error("[sync:%s] workouts error: %s", username, e)
                details["workouts"] = {"fetched": 0, "new": 0, "error": str(e)}

        errors = [k for k, d in details.items() if "error" in d]
        step = "¡Sincronización completada!" if not errors else f"Completada con errores en: {', '.join(errors)}"
        _set(username, pct=100, step=step, state="done", details=details, finished_at=time.time())
        logger.info("[sync:%s] done — %s", username, details)

    except Exception as e:
        logger.error("[sync:%s] fatal: %s", username, e)
        _set(username, state="error", error=str(e), step=f"Error crítico: {e}")


@router.post("")
def trigger_sync(
    days: int = 30,
    background_tasks: BackgroundTasks = BackgroundTasks(),
    username: str = Depends(get_current_user),
):
    if _status.get(username, {}).get("state") == "running":
        return {"message": "Ya hay una sincronización en curso"}
    background_tasks.add_task(_run_sync, username, days)
    return {"message": "Sync iniciado"}


@router.get("/status")
def sync_status(username: str = Depends(get_current_user)):
    return _status.get(username, {"state": "idle", "pct": 0, "step": "", "error": None, "details": {}})
