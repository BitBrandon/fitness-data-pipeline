"""AI wellness agent — builds context from real user data and calls the LLM (Groq)."""
import os
from datetime import date, timedelta
from src.storage.repositories import get_user_rows
from src.api.llm_client import chat

SYSTEM_PROMPT = """
Eres el asistente personal de salud y fitness de Monster Fit.
Tu usuario es una persona real que lleva un seguimiento de su actividad, sueño, entrenos, peso, pulso y comidas.
Habla siempre en español, en tono cercano y motivador pero directo.
Basate ÚNICAMENTE en los datos que se te proporcionan. No inventes cifras.
Cuando des consejos, sé concreto y práctico. Máximo 3-4 frases por respuesta.
Si te piden ideas de comidas, propón platos sencillos usando preferentemente lo que hay en su despensa y ajustados a lo que le falta del día (sobre todo proteína). Si algo no está en los datos, dilo en vez de suponerlo. No conoces sus objetivos de calorías o proteína: si das una cifra de referencia, di que es orientativa.
Si el usuario hace una pregunta fuera de sus datos de salud o comida, redirige amablemente al tema de fitness.
""".strip()

def _get_user_rows(table: str, username: str) -> list[dict]:
    try:
        return get_user_rows(table, username)
    except Exception:
        return []

def _last_n(rows: list[dict], n: int, date_key: str = "date") -> list[dict]:
    sorted_rows = sorted(rows, key=lambda r: str(r.get(date_key, "")))
    return sorted_rows[-n:]

def _nutrition_block(username: str) -> list[str]:
    """Meals: today so far and the last week's averages (days without entries are days not logged)."""
    from src.nutrition import service as nutrition
    lines = []
    try:
        today = nutrition.day(username, nutrition.today())
        week = nutrition.weekly(username)
    except Exception:
        return lines
    t = today["totals"]
    lines.append("\nCOMIDAS:")
    if t["kcal"]:
        lines.append(f"  Hoy hasta ahora: {int(t['kcal'])} kcal, {int(t['protein_g'])} g proteína, "
                     f"{int(t['carbs_g'])} g hidratos, {int(t['fat_g'])} g grasa")
        for meal, entries in today["meals"].items():
            if entries:
                lines.append(f"  - {meal}: " + ", ".join(f"{e['name']} ({int(e['kcal'])} kcal)" for e in entries))
    else:
        lines.append("  Hoy aún no ha apuntado comidas.")
    s = week["this_week"]
    if s and s.get("days_logged"):
        lines.append(f"  Últimos 7 días (días apuntados: {s['days_logged']}): media {int(s['avg_kcal'])} kcal y {int(s['avg_protein_g'])} g de proteína al día")
    change = week["weight"]["change_vs_week_ago"]
    if change is not None:
        lines.append(f"  Peso frente a hace una semana: {'+' if change > 0 else ''}{change} kg")
    return lines


def _pantry_block(username: str) -> list[str]:
    """What is at home, so meal ideas can use it (names only, no prices)."""
    from src.pantry import service as pantry
    from src.storage import finance as households
    try:
        items = [i for i in pantry.list_items(households.household_of(username)) if i["quantity"] > 0]
    except Exception:
        return []
    if not items:
        return []
    return ["\nDESPENSA (lo que hay en casa):", "  " + ", ".join(f"{i['name']} ({i['quantity']:g} {i['unit']})" for i in items[:60])]


def build_context(username: str) -> str:
    """Fetch recent data for a user and format it as a readable summary."""
    today = date.today()
    week_ago = today - timedelta(days=7)

    activity = _last_n(_get_user_rows("daily_activity", username), 7)
    sleep    = _last_n(_get_user_rows("sleep", username), 7)
    hr       = _last_n(_get_user_rows("heart_rate_daily", username), 7)
    weight   = _last_n(_get_user_rows("body_weight", username), 5)
    workouts = _last_n(_get_user_rows("workouts", username), 20, "date")

    lines = [f"=== Datos de {username} — últimos 7 días ===", f"Fecha hoy: {today}"]

    # Activity
    if activity:
        avg_steps = int(sum(r.get("steps") or 0 for r in activity) / len(activity))
        avg_cal   = int(sum(r.get("calories") or 0 for r in activity) / len(activity))
        last_act  = activity[-1]
        lines.append(f"\nACTIVIDAD:")
        lines.append(f"  Hoy: {last_act.get('steps', '?')} pasos, {int(last_act.get('calories', 0))} kcal")
        lines.append(f"  Media 7d: {avg_steps} pasos/día, {avg_cal} kcal/día")

    # Sleep
    if sleep:
        avg_sleep = round(sum(r.get("duration_hours") or 0 for r in sleep) / len(sleep), 1)
        last_sl   = sleep[-1]
        lines.append(f"\nSUEÑO:")
        lines.append(f"  Última noche: {last_sl.get('duration_hours', '?')}h "
                     f"(profundo: {last_sl.get('deep_min', 0)}min, REM: {last_sl.get('rem_min', 0)}min)")
        lines.append(f"  Media 7d: {avg_sleep}h por noche")

    # Heart rate
    if hr:
        avg_hr  = int(sum(r.get("hr_avg") or 0 for r in hr) / len(hr))
        last_hr = hr[-1]
        lines.append(f"\nPULSO:")
        lines.append(f"  Hoy: {last_hr.get('hr_avg', '?')} bpm promedio (máx {last_hr.get('hr_max', '?')} bpm)")
        lines.append(f"  Media 7d: {avg_hr} bpm promedio diario")
        resting = [r["resting_hr"] for r in hr if r.get("resting_hr")]
        if resting:
            lines.append(f"  Pulso en reposo: último {int(resting[-1])} bpm, media 7d {int(sum(resting) / len(resting))} bpm")

    # Recovery metrics
    health = _last_n(_get_user_rows("daily_health", username), 7)
    if health:
        hrv = [r["hrv_ms"] for r in health if r.get("hrv_ms")]
        spo2 = [r["spo2_avg"] for r in health if r.get("spo2_avg")]
        lines.append(f"\nRECUPERACIÓN:")
        if hrv:
            lines.append(f"  VFC (HRV): último {hrv[-1]:.0f} ms, media 7d {sum(hrv) / len(hrv):.0f} ms")
        if spo2:
            lines.append(f"  SpO2 nocturna: último {spo2[-1]:.1f}%")

    # Weight
    if weight:
        last_w = weight[-1]
        first_w = weight[0]
        delta  = round(float(last_w.get("weight", 0)) - float(first_w.get("weight", 0)), 1)
        lines.append(f"\nPESO:")
        lines.append(f"  Último registro: {last_w.get('weight', '?')} kg ({last_w.get('date', '?')})")
        if len(weight) > 1:
            lines.append(f"  Variación últimos {len(weight)} registros: {'+' if delta > 0 else ''}{delta} kg")

    # Workouts summary
    if workouts:
        unique_dates = set(str(r.get("date", ""))[:10] for r in workouts)
        exercises    = list({r.get("exercise", "") for r in workouts if r.get("exercise")})[:5]
        lines.append(f"\nENTRENOS:")
        lines.append(f"  Sesiones recientes: {len(unique_dates)} días con entreno")
        lines.append(f"  Ejercicios trabajados: {', '.join(exercises)}")

    lines += _nutrition_block(username)
    lines += _pantry_block(username)
    try:
        from src.training import extra
        injury = extra.get_pref(username, "injury")
        week = extra.listing(username, (today - timedelta(days=6)).isoformat(), today.isoformat())
        if injury:
            lines.append(f"\nLESIÓN / LIMITACIÓN ACTUAL: {injury}. Adapta los consejos de entreno y de calorías a eso.")
        if week:
            lines.append("\nEJERCICIO SIN RELOJ (últimos 7 días, calorías estimadas): " + "; ".join(f"{e['date']} {e['title']} ~{e['kcal']} kcal" for e in week[:8]))
    except Exception:
        pass
    return "\n".join(lines)


def get_insights(username: str) -> str:
    """Generate a wellness insight summary for the user."""
    context = build_context(username)
    prompt  = (
        f"{context}\n\n"
        "Dame un resumen motivador de cómo va mi semana: qué está bien, qué podría mejorar, "
        "y un consejo concreto para hoy. Sé breve y directo."
    )
    return chat(SYSTEM_PROMPT, prompt)


def answer_question(username: str, question: str) -> str:
    """Answer a user's free-form question about their health data."""
    context = build_context(username)
    prompt  = f"{context}\n\nPregunta del usuario: {question}"
    return chat(SYSTEM_PROMPT, prompt)
