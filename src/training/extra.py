"""Exercise the watch does not count (punching bag, push-ups, curls at home...).
You describe it in words, the AI estimates the calories for your weight, you review and save it.
It is an estimate: good for keeping a rough account, not a measurement.
"""

import json
import re
import uuid
from datetime import date as _date, datetime

from src.api.llm_client import chat
from src.storage import db
from src.storage.repositories import get_user_rows

SYSTEM = (
    "Eres un entrenador que estima las calorías gastadas en ejercicio, de forma honesta y prudente. "
    "Usas valores MET típicos (saco de boxeo ~6-8 MET, flexiones y ejercicios con peso corporal ~4-6 MET, pesas ligeras ~3-5 MET) "
    "y el peso de la persona. Cuenta solo el tiempo de esfuerzo real (series), no los descansos largos."
)


class ExtraError(ValueError):
    """Invalid input; the API turns it into a 400 with this message (in Spanish)."""


def _weight(user_id):
    rows = [r for r in get_user_rows("body_weight", user_id) if r.get("weight")]
    return float(rows[-1]["weight"]) if rows else None


def estimate(user_id, text):
    text = (text or "").strip()
    if len(text) < 3:
        raise ExtraError("Cuéntame qué has hecho (por ejemplo: 10 minutos de saco de boxeo y 3 series de 10 flexiones).")
    weight = _weight(user_id)
    prompt = (
        f"Persona de {weight:g} kg." if weight else "Persona adulta (peso desconocido: supón 75 kg)."
    ) + f"\nHa hecho: {text[:600]}\n" \
        'Responde SOLO con JSON: {"items": [{"name": str, "minutes": number, "kcal": number}], "notes": "una frase con lo que has supuesto"}. ' \
        "Un elemento por actividad; minutes = minutos de esfuerzo (estima si no los dice)."
    match = re.search(r"\{.*\}", chat(SYSTEM, prompt, max_tokens=1500), re.S)
    try:
        data = json.loads(match.group(0))
        items = [{"name": str(i["name"])[:80], "minutes": round(max(float(i["minutes"]), 0), 1), "kcal": round(min(max(float(i["kcal"]), 0), 3000))}
                 for i in data.get("items", [])][:10]
    except (AttributeError, ValueError, KeyError, TypeError):
        raise ExtraError("No he conseguido calcularlo esta vez; prueba otra vez.")
    if not items:
        raise ExtraError("No he entendido qué ejercicio fue; cuéntalo con más detalle.")
    return {"items": items, "kcal": sum(i["kcal"] for i in items), "minutes": round(sum(i["minutes"] for i in items), 1),
            "notes": str(data.get("notes", ""))[:240], "weight_kg": weight}


def save(user_id, p):
    kcal = float(p.get("kcal") or 0)
    if not 0 < kcal <= 5000:
        raise ExtraError("Las calorías no son válidas.")
    day = str(p.get("date") or _date.today().isoformat())[:10]
    try:
        _date.fromisoformat(day)
    except ValueError:
        raise ExtraError("La fecha no es válida.")
    entry_id = f"x_{uuid.uuid4().hex[:12]}"
    db.write_rows("extra_activity", [{
        "user_id": user_id, "entry_id": entry_id, "date": day, "title": str(p.get("title") or "Actividad")[:100],
        "minutes": float(p.get("minutes") or 0), "kcal": round(kcal), "detail": json.dumps(p.get("items") or [], ensure_ascii=False),
        "created_at": datetime.now().isoformat(timespec="seconds")}])
    return entry_id


def listing(user_id, start, end):
    with db.connect() as conn:
        rows = [dict(r) for r in conn.execute(
            "SELECT * FROM extra_activity WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date DESC, created_at DESC", [user_id, start, end])]
    for r in rows:
        r["items"] = json.loads(r.pop("detail") or "[]")
    return rows


def delete(user_id, entry_id):
    with db.connect() as conn:
        if not conn.execute("DELETE FROM extra_activity WHERE user_id = ? AND entry_id = ?", [user_id, entry_id]).rowcount:
            raise ExtraError("No encuentro esa actividad.")


def get_pref(user_id, key):
    with db.connect() as conn:
        row = conn.execute("SELECT value FROM user_prefs WHERE user_id = ? AND key = ?", [user_id, key]).fetchone()
    return row["value"] if row else ""


def set_pref(user_id, key, value):
    value = (value or "").strip()[:300]
    with db.connect() as conn:
        if value:
            conn.execute("INSERT OR REPLACE INTO user_prefs (user_id, key, value) VALUES (?, ?, ?)", [user_id, key, value])
        else:
            conn.execute("DELETE FROM user_prefs WHERE user_id = ? AND key = ?", [user_id, key])
