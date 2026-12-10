"""Meal log rules: validate entries, build day views and daily totals."""

import re
import uuid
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


# ── Saved dishes, recent foods, repeating an entry ────────────────────────────

_COUNT_SUFFIX = re.compile(r"^(.*) × ([0-9]+(?:[.,][0-9]+)?)$")


def _count(n):
    return f"{n:g}".replace(".", ",")


def _scaled_name(name, multiplier):
    """'Huevo frito × 2' scaled by 1.5 → 'Huevo frito × 3'; 'Paella' by 2 → 'Paella × 2'."""
    match = _COUNT_SUFFIX.match(name)
    base, n = (match.group(1), float(match.group(2).replace(",", "."))) if match else (name, 1.0)
    n = round(n * multiplier, 2)
    return base if n == 1 else f"{base} × {_count(n)}"


def _multiplier(value):
    m = _number(value if value is not None else 1, "las raciones", required=True, maximum=50)
    if not m:
        raise NutritionError("Las raciones tienen que ser más de 0.")
    return m


def _scaled(row, multiplier):
    return {k: (None if row.get(k) is None else round(row[k] * multiplier, 1)) for k in ("grams", "kcal", "protein_g", "carbs_g", "fat_g")}


def save_my_food(user_id, p):
    name = re.sub(r"\s+", " ", str(p.get("name") or "")).strip()
    if not name:
        raise NutritionError("El plato necesita un nombre.")
    existing = next((f for f in repo.my_foods(user_id) if f["name"].lower() == name.lower()), None)
    food_id = str(p.get("food_id") or (existing or {}).get("food_id") or f"mf_{uuid.uuid4().hex[:12]}")
    if not re.fullmatch(r"[A-Za-z0-9_-]{3,64}", food_id):
        raise NutritionError("Identificador no válido.")
    old = repo.get_my_food(user_id, food_id) or {}
    row = {"food_id": food_id, "name": name[:120],
           "grams": _number(p.get("grams"), "los gramos", maximum=5000),
           "kcal": _number(p.get("kcal"), "las calorías", required=True, maximum=10000),
           "protein_g": _number(p.get("protein_g"), "la proteína", maximum=1000),
           "carbs_g": _number(p.get("carbs_g"), "los hidratos", maximum=1000),
           "fat_g": _number(p.get("fat_g"), "la grasa", maximum=1000),
           "code": (str(p["code"])[:32] if p.get("code") else None),
           "uses": old.get("uses") or 0, "last_used": old.get("last_used")}
    repo.save_my_food(user_id, row)
    return food_id


def my_foods(user_id):
    return repo.my_foods(user_id)


def log_my_food(user_id, food_id, date, meal, multiplier=1):
    """Eat a saved dish: one entry per call, scaled by the number of portions."""
    food = repo.get_my_food(user_id, food_id)
    if not food:
        raise NutritionError("Plato no encontrado.")
    m = _multiplier(multiplier)
    entry_id = save_entry(user_id, {"entry_id": f"f_{uuid.uuid4().hex[:16]}", "date": date, "meal": meal,
                                    "name": _scaled_name(food["name"], m), "source": "manual", "code": food["code"],
                                    **_scaled(food, m)})
    repo.save_my_food(user_id, {**food, "uses": (food["uses"] or 0) + 1, "last_used": today()})
    return entry_id


def repeat_entry(user_id, entry_id, date, meal, multiplier=1):
    """Eat the same thing again (from recents or the day view)."""
    entry = repo.get_entry(user_id, entry_id)
    if not entry:
        raise NutritionError("Comida no encontrada.")
    m = _multiplier(multiplier)
    return save_entry(user_id, {"entry_id": f"f_{uuid.uuid4().hex[:16]}", "date": date, "meal": meal,
                                "name": _scaled_name(entry["name"], m), "source": entry["source"], "code": entry["code"],
                                **_scaled(entry, m)})


def recent(user_id, days=60, limit=30):
    """What was eaten lately, most recent first, one row per food (the last entry's values).
    Pantry entries are left out: repeating them would not take stock out of the pantry."""
    since = (datetime.now(LOCAL_TZ).date() - timedelta(days=days)).isoformat()
    saved = {f["name"].lower() for f in repo.my_foods(user_id)}
    groups = {}
    for e in repo.entries_since(user_id, since):
        if e["source"] == "despensa":
            continue
        key = e["name"].lower()
        if key in groups:
            groups[key]["times"] += 1
        else:
            groups[key] = {"entry_id": e["entry_id"], "name": e["name"], "meal": e["meal"], "grams": e["grams"],
                           "kcal": e["kcal"], "protein_g": e["protein_g"], "carbs_g": e["carbs_g"], "fat_g": e["fat_g"],
                           "code": e["code"], "last_date": e["date"], "times": 1, "saved": key in saved}
    return list(groups.values())[:limit]


# ── Weekly summary ────────────────────────────────────────────────────────────

def _stats(days):
    logged = [d for d in days if d["kcal"] is not None]
    avg = lambda key: round(sum(d[key] or 0 for d in logged) / len(logged), 1) if logged else None
    return {"days_logged": len(logged), "avg_kcal": round(avg("kcal")) if logged else None,
            "avg_protein_g": avg("protein_g"), "avg_carbs_g": avg("carbs_g"), "avg_fat_g": avg("fat_g")}


def weekly(user_id):
    """Last 7 days and the 7 before: averages over the days that have entries (an empty day
    is a day not logged, not a day of fasting), plus the weight change over the week."""
    end = datetime.now(LOCAL_TZ).date()
    dates = [(end - timedelta(days=i)).isoformat() for i in range(13, -1, -1)]
    totals = {t["date"]: t for t in repo.daily_totals(user_id, dates[0])}
    rows = [{"date": d, "kcal": totals[d]["kcal"] if d in totals else None,
             "protein_g": totals[d]["protein_g"] if d in totals else None,
             "carbs_g": totals[d]["carbs_g"] if d in totals else None,
             "fat_g": totals[d]["fat_g"] if d in totals else None} for d in dates]
    from src.storage import db  # weight lives in body_weight (Monster Fit)
    weights = sorted((w for w in db.read_rows("body_weight", user_id) if w.get("weight") is not None), key=lambda w: w["date"])
    latest = weights[-1] if weights and weights[-1]["date"] <= end.isoformat() else None
    week_ago = (end - timedelta(days=7)).isoformat()
    before = [w for w in weights if w["date"] <= week_ago]
    change = None
    if latest and before and latest["date"] > before[-1]["date"]:
        change = round(latest["weight"] - before[-1]["weight"], 1)
    return {"days": rows[7:], "this_week": _stats(rows[7:]), "prev_week": _stats(rows[:7]),
            "weight": {"latest": latest["weight"] if latest else None, "latest_date": latest["date"] if latest else None,
                       "change_vs_week_ago": change}}
