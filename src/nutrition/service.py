"""Meal log rules: validate entries, build day views and daily totals."""

import re
from datetime import date as date_type, datetime, timedelta

from src.storage import nutrition as repo
from src.training.service import LOCAL_TZ

MEALS = ("desayuno", "comida", "merienda", "cena", "picoteo")
SOURCES = ("manual", "off", "ia", "despensa")


class NutritionError(ValueError):
    """Invalid input; the API turns it into a 400 with this message (in Spanish)."""


def _number(value, field, required=False, maximum=None):
    if value is None or value == "":
        if required:
            raise NutritionError(f"Falta {field}.")
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise NutritionError(f"Valor no válido en {field}.")
    if number < 0 or (maximum is not None and number > maximum):
        raise NutritionError(f"{field} fuera de rango.")
    return round(number, 1)


def _date(value):
    try:
        return date_type.fromisoformat(value).isoformat()
    except (TypeError, ValueError):
        raise NutritionError(f"Fecha no válida: {value!r}")


def today():
    return datetime.now(LOCAL_TZ).date().isoformat()


def save_entry(user_id, payload):
    entry_id = str(payload.get("entry_id") or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,64}", entry_id):
        raise NutritionError("Identificador no válido.")
    name = re.sub(r"\s+", " ", str(payload.get("name") or "")).strip()
    if not name:
        raise NutritionError("El alimento necesita un nombre.")
    meal = payload.get("meal")
    if meal not in MEALS:
        raise NutritionError("Momento del día no válido.")
    source = payload.get("source") or "manual"
    if source not in SOURCES:
        raise NutritionError("Origen no válido.")
    row = {
        "entry_id": entry_id, "date": _date(payload.get("date")), "meal": meal, "name": name[:120],
        "grams": _number(payload.get("grams"), "los gramos", maximum=5000),
        "kcal": _number(payload.get("kcal"), "las calorías", required=True, maximum=10000),
        "protein_g": _number(payload.get("protein_g"), "la proteína", maximum=1000),
        "carbs_g": _number(payload.get("carbs_g"), "los hidratos", maximum=1000),
        "fat_g": _number(payload.get("fat_g"), "la grasa", maximum=1000),
        "source": source, "code": (str(payload["code"])[:32] if payload.get("code") else None),
        "logged_at": datetime.now(LOCAL_TZ).replace(tzinfo=None, microsecond=0).isoformat(),
    }
    repo.save_entry(user_id, row)
    return entry_id


def day(user_id, date):
    """Entries of one day grouped by meal, with totals."""
    date = _date(date)
    entries = repo.entries_for_day(user_id, date)
    totals = {k: round(sum(e[k] or 0 for e in entries), 1) for k in ("kcal", "protein_g", "carbs_g", "fat_g")}
    return {"date": date, "totals": totals,
            "meals": {m: [e for e in entries if e["meal"] == m] for m in MEALS}}


def summary(user_id, days=30):
    days = max(1, min(int(days), 365))
    since = (datetime.now(LOCAL_TZ).date() - timedelta(days=days - 1)).isoformat()
    return repo.daily_totals(user_id, since)
