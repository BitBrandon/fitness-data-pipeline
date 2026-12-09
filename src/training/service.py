"""Training log rules: validate workouts/routines and keep the legacy tables in step.

Sessions and sets are the source of truth. After any change, the flat `workouts` table and
the derived tables (exercise_summary, prs, weekly_volume) are rebuilt from them, so charts,
PRs and the AI coach keep working unchanged.
"""

import re
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

import pandas as pd

from src.analysis.training_analysis import build_exercise_summary, build_prs, build_weekly_volume
from src.storage import training as repo
from src.training.catalog import CATALOG, EQUIPMENT, KINDS, MUSCLES

LOCAL_TZ = ZoneInfo("Europe/Madrid")
SET_TYPES = ("normal", "warmup", "drop", "failure")

# Fields each kind of exercise records; the rest are dropped.
KIND_FIELDS = {
    "weight_reps": ("weight", "reps"),
    "reps": ("reps",),
    "duration": ("duration_s",),
    "cardio": ("duration_s", "distance_km"),
}

# The flat `workouts` table always used Hevy's CSV date format (English month names).
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


class TrainingError(ValueError):
    """Invalid input; the API turns it into a 400 with this message (in Spanish)."""


def legacy_date(local_iso):
    dt = datetime.fromisoformat(local_iso)
    return f"{dt.day:02d} {_MONTHS[dt.month - 1]} {dt.year}, {dt.hour:02d}:{dt.minute:02d}"


def to_local_iso(value):
    """Any ISO datetime → naive local time (Europe/Madrid), to the second."""
    try:
        dt = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        raise TrainingError(f"Fecha no válida: {value!r}")
    if dt.tzinfo is not None:
        dt = dt.astimezone(LOCAL_TZ).replace(tzinfo=None)
    return dt.replace(microsecond=0).isoformat()


# ── Exercises ─────────────────────────────────────────────────────────────────

def exercises(user_id):
    """Catalog + the user's own exercises, as {id: exercise}."""
    result = dict(CATALOG)
    for ex in repo.custom_exercises(user_id):
        result[ex["id"]] = ex
    return result


def create_exercise(user_id, name, muscle, equipment, kind):
    name = re.sub(r"\s+", " ", (name or "")).strip()
    if not name:
        raise TrainingError("El ejercicio necesita un nombre.")
    if muscle not in MUSCLES or equipment not in EQUIPMENT or kind not in KINDS:
        raise TrainingError("Músculo, material o tipo de ejercicio no válido.")
    if any(ex["name"].lower() == name.lower() for ex in exercises(user_id).values()):
        raise TrainingError(f"Ya existe un ejercicio llamado «{name}».")
    exercise = {"id": f"custom_{uuid.uuid4().hex[:10]}", "name": name, "muscle": muscle,
                "equipment": equipment, "kind": kind, "custom": True}
    repo.add_custom_exercise(user_id, exercise)
    return exercise


def _number(value, field, minimum=0):
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise TrainingError(f"Valor no válido en {field}.")
    if number < minimum:
        raise TrainingError(f"{field} no puede ser negativo.")
    return number


def _set_values(raw, kind):
    """Keep only the fields this kind of exercise uses."""
    values = {f: _number(raw.get(f), f) for f in ("weight", "reps", "duration_s", "distance_km")}
    return {f: (values[f] if f in KIND_FIELDS[kind] else None) for f in values}


def _exercise_or_error(known, exercise_id):
    exercise = known.get(exercise_id)
    if exercise is None:
        raise TrainingError(f"Ejercicio desconocido: {exercise_id}")
    return exercise


# ── Sessions ──────────────────────────────────────────────────────────────────

def save_session(user_id, payload, source="app"):
    """Validate and store a finished (or edited) workout. Returns the session id."""
    known = exercises(user_id)
    session_id = str(payload.get("session_id") or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,64}", session_id):
        raise TrainingError("Identificador de entrenamiento no válido.")
    started_at = to_local_iso(payload.get("started_at"))
    ended_at = to_local_iso(payload["ended_at"]) if payload.get("ended_at") else None
    if ended_at and ended_at < started_at:
        raise TrainingError("El entrenamiento no puede terminar antes de empezar.")

    set_rows = []
    for ex_position, block in enumerate(payload.get("exercises") or []):
        exercise = _exercise_or_error(known, block.get("exercise_id"))
        for set_index, raw in enumerate(block.get("sets") or []):
            set_type = raw.get("set_type") or "normal"
            if set_type not in SET_TYPES:
                raise TrainingError(f"Tipo de serie no válido: {set_type}")
            values = _set_values(raw, exercise["kind"])
            if all(v is None for v in values.values()):
                continue  # empty row the user never filled in
            set_rows.append({"ex_position": ex_position, "set_index": set_index,
                             "exercise_id": exercise["id"], "set_type": set_type, **values})
    if not set_rows:
        raise TrainingError("El entrenamiento no tiene ninguna serie.")

    title = (payload.get("title") or "").strip() or "Entrenamiento"
    repo.save_session(user_id, {
        "session_id": session_id, "title": title[:80], "routine_id": payload.get("routine_id"),
        "started_at": started_at, "ended_at": ended_at,
        "notes": (payload.get("notes") or "").strip() or None, "source": source,
    }, set_rows)
    rebuild_workout_tables(user_id)
    return session_id


def delete_session(user_id, session_id):
    deleted = repo.delete_session(user_id, session_id)
    if deleted:
        rebuild_workout_tables(user_id)
    return deleted


def session_detail(user_id, session_id):
    session = repo.get_session(user_id, session_id)
    if session is None:
        return None
    known = exercises(user_id)
    blocks = []
    for s in session.pop("sets"):
        if not blocks or blocks[-1]["ex_position"] != int(s["ex_position"]):
            ex = known.get(s["exercise_id"], {"name": s["exercise_id"], "kind": "weight_reps"})
            blocks.append({"ex_position": int(s["ex_position"]), "exercise_id": s["exercise_id"],
                           "name": ex["name"], "kind": ex["kind"], "sets": []})
        blocks[-1]["sets"].append({k: s[k] for k in ("set_type", "weight", "reps", "duration_s", "distance_km")})
    session["exercises"] = blocks
    return session


def session_list(user_id, limit=20, offset=0):
    """Recent sessions with totals (duration, sets, volume, exercise names)."""
    known = exercises(user_id)
    result = []
    for s in repo.list_sessions(user_id, limit, offset):
        detail = session_detail(user_id, s["session_id"])
        sets = [x for ex in detail["exercises"] for x in ex["sets"]]
        minutes = None
        if s["ended_at"]:
            minutes = round((datetime.fromisoformat(s["ended_at"])
                             - datetime.fromisoformat(s["started_at"])).total_seconds() / 60)
        result.append({
            **s, "duration_min": minutes, "total_sets": len(sets),
            "total_volume": round(sum((x["weight"] or 0) * (x["reps"] or 0) for x in sets), 1),
            "exercises": [known.get(ex["exercise_id"], ex)["name"] for ex in detail["exercises"]],
        })
    return result


# ── Routines ──────────────────────────────────────────────────────────────────

def save_routine(user_id, payload, routine_id=None):
    known = exercises(user_id)
    name = (payload.get("name") or "").strip()
    if not name:
        raise TrainingError("La rutina necesita un nombre.")
    routine_id = routine_id or f"r_{uuid.uuid4().hex[:12]}"
    set_rows = []
    for ex_position, block in enumerate(payload.get("exercises") or []):
        exercise = _exercise_or_error(known, block.get("exercise_id"))
        rest_s = _number(block.get("rest_s"), "descanso")
        sets = block.get("sets") or [{}]
        for set_index, raw in enumerate(sets):
            set_rows.append({"ex_position": ex_position, "set_index": set_index,
                             "exercise_id": exercise["id"], "rest_s": rest_s,
                             **{k: v for k, v in _set_values(raw, exercise["kind"]).items()}})
    if not set_rows:
        raise TrainingError("La rutina no tiene ejercicios.")
    repo.save_routine(user_id, {
        "routine_id": routine_id, "name": name[:80],
        "notes": (payload.get("notes") or "").strip() or None,
        "position": payload.get("position") or 0,
        "updated_at": datetime.now(LOCAL_TZ).replace(tzinfo=None, microsecond=0).isoformat(),
    }, set_rows)
    return routine_id


def routine_list(user_id):
    """Routines grouped as exercises → planned sets, ready for the app."""
    known = exercises(user_id)
    result = []
    for r in repo.list_routines(user_id):
        blocks = []
        for s in r.pop("sets"):
            if not blocks or blocks[-1]["ex_position"] != int(s["ex_position"]):
                ex = known.get(s["exercise_id"], {"name": s["exercise_id"], "kind": "weight_reps"})
                blocks.append({"ex_position": int(s["ex_position"]), "exercise_id": s["exercise_id"],
                               "name": ex["name"], "kind": ex["kind"],
                               "rest_s": int(s["rest_s"]) if s["rest_s"] is not None else None,
                               "sets": []})
            blocks[-1]["sets"].append({k: s[k] for k in ("weight", "reps", "duration_s", "distance_km")})
        r["exercises"] = blocks
        result.append(r)
    return result


# ── Legacy tables ─────────────────────────────────────────────────────────────

def rebuild_workout_tables(user_id):
    """Regenerate `workouts` and the derived tables from sessions + sets."""
    known = exercises(user_id)
    flat = []
    counters = {}
    for s in repo.all_sets_with_sessions(user_id):
        exercise = known.get(s["exercise_id"])
        if exercise is None or exercise["kind"] not in ("weight_reps", "reps"):
            continue  # time/cardio sets have no weight × reps volume
        date = legacy_date(s["started_at"])
        key = (s["session_id"], s["exercise_id"])
        index = counters[key] = counters.get(key, -1) + 1  # an exercise can appear twice in a session
        weight = s["weight"] or 0.0
        reps = s["reps"] or 0.0
        flat.append({"workout": s["title"], "date": date, "exercise": exercise["name"],
                     "set_index": index, "reps": reps, "weight": weight, "volume": weight * reps})
    repo.replace_user_rows("workouts", user_id, flat)

    if not flat:
        for table in ("exercise_summary", "prs", "weekly_volume"):
            repo.replace_user_rows(table, user_id, [])
        return 0
    df = pd.DataFrame(flat)
    for table, frame in (("exercise_summary", build_exercise_summary(df)),
                         ("prs", build_prs(df)),
                         ("weekly_volume", build_weekly_volume(df))):
        rows = [{k: (v.item() if hasattr(v, "item") else v) for k, v in r.items()}
                for r in frame.to_dict("records")]
        repo.replace_user_rows(table, user_id, rows)
    return len(flat)
