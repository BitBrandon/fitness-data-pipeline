"""Exercise without the watch (punching bag, home exercises) and small personal settings (injury)."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.api_server.deps import get_current_user
from src.training import extra

router = APIRouter(tags=["extra"])
PREF_KEYS = ("injury",)


def _run(fn, *args):
    try:
        return fn(*args)
    except extra.ExtraError as e:
        raise HTTPException(status_code=400, detail=str(e))


class EstimateIn(BaseModel):
    text: str


class SaveIn(BaseModel):
    title: str = "Actividad"
    date: str | None = None
    minutes: float = 0
    kcal: float
    items: list[dict] = []


class PrefIn(BaseModel):
    value: str = ""


@router.post("/extra-activity/estimate")
def estimate(body: EstimateIn, user: str = Depends(get_current_user)):
    try:
        return _run(extra.estimate, user, body.text)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="El asistente no ha podido calcularlo ahora mismo; prueba en un momento.")


@router.post("/extra-activity")
def save(body: SaveIn, user: str = Depends(get_current_user)):
    return {"entry_id": _run(extra.save, user, body.model_dump())}


@router.get("/extra-activity")
def listing(days: int = 14, user: str = Depends(get_current_user)):
    end = date.today()
    return extra.listing(user, (end - timedelta(days=max(1, min(days, 365)) - 1)).isoformat(), end.isoformat())


@router.delete("/extra-activity/{entry_id}")
def remove(entry_id: str, user: str = Depends(get_current_user)):
    _run(extra.delete, user, entry_id)
    return {"deleted": entry_id}


@router.get("/prefs/{key}")
def get_pref(key: str, user: str = Depends(get_current_user)):
    if key not in PREF_KEYS:
        raise HTTPException(status_code=404, detail="Ajuste desconocido.")
    return {"key": key, "value": extra.get_pref(user, key)}


@router.put("/prefs/{key}")
def put_pref(key: str, body: PrefIn, user: str = Depends(get_current_user)):
    if key not in PREF_KEYS:
        raise HTTPException(status_code=404, detail="Ajuste desconocido.")
    extra.set_pref(user, key, body.value)
    return {"key": key, "value": extra.get_pref(user, key)}
