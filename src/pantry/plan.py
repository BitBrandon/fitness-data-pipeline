"""Weekly menu: an AI proposes a dish for each meal using what is at home; the ingredients are added
up, compared with the pantry, and what is missing goes onto the shopping list.
The menu is a suggestion: any slot can be removed or asked again.
"""

import json
import re
from datetime import date as _date, datetime, timedelta

from src.api.llm_client import chat
from src.pantry import service
from src.pantry.service import PantryError
from src.storage import pantry as repo

MEALS = ("desayuno", "comida", "cena")        # all the meals a menu can have
DEFAULT_MEALS = ("desayuno", "cena")             # what is planned unless asked otherwise
PLAN_UNITS = ("ud", "g", "kg", "ml", "L", "paquete", "lata", "botella", "bolsa")

SYSTEM = (
    "Eres un cocinero práctico que planifica el menú semanal de una persona que quiere comer en casa, sencillo, "
    "variado y con buena proteína. Platos de menos de 30 minutos, con ingredientes de supermercado español. "
    "Aprovecha lo que ya hay en casa y repite ingredientes entre días para no desperdiciar. Español de España."
)


def _iso(d):
    return d.isoformat() if isinstance(d, _date) else str(d)


def _ingredients(raw):
    out = []
    for i in raw or []:
        try:
            unit = i.get("unit") if i.get("unit") in PLAN_UNITS else "ud"
            cat = i.get("category") if i.get("category") in service.CATEGORIES else "Otros"
            qty = round(float(i["quantity"]), 2)
            name = re.sub(r"\s+", " ", str(i["name"])).strip()[:60]
            if name and qty > 0:
                out.append({"name": name, "quantity": qty, "unit": unit, "category": cat})
        except (KeyError, TypeError, ValueError):
            continue
    return out


def _slot(date, meal, dish):
    ing = _ingredients(dish.get("ingredients"))
    name = str(dish.get("name") or "").strip()[:80]
    if not name or not ing:
        return None
    return {"date": date, "meal": meal, "dish": name, "ingredients": json.dumps(ing, ensure_ascii=False),
            "kcal": round(float(dish.get("kcal") or 0)), "protein_g": round(float(dish.get("protein_g") or 0), 1),
            "updated_at": datetime.now().isoformat(timespec="seconds")}


_SHARE = {"desayuno": 0.22, "comida": 0.35, "cena": 0.33}


def _targets(meals, kcal_goal):
    """kcal of one dish per meal, e.g. "desayuno ~550 kcal, cena ~800 kcal"."""
    return ", ".join(f"{m} ~{int(round(kcal_goal * _SHARE[m] / 50) * 50)} kcal" for m in meals)


def _pantry_text(household_id):
    items = [i for i in repo.items(household_id) if i["quantity"] > 0]
    def line(i):
        d = service.days_left(i)
        soon = f", caduca {'ya' if d < 0 else f'en {d} días'}" if d is not None and d <= 5 else ""
        return f"{i['name']} ({i['quantity']:g} {i['unit']}{soon})"
    text = ", ".join(line(i) for i in items[:60]) or "nada apuntado"
    return text + ("\nUsa primero lo que caduca pronto." if "caduca" in text else "")


def _ask(prompt, max_tokens):
    """Ask the model for JSON; the free model sometimes answers with broken JSON, so try a few times."""
    last = None
    for _ in range(3):
        try:
            return _json(chat(SYSTEM, prompt, max_tokens=max_tokens))
        except PantryError as e:
            last = e
    raise last


def _json(text):
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        raise PantryError("La IA no devolvió un menú que pueda leer; prueba otra vez.")
    try:
        return json.loads(match.group(0))
    except ValueError:
        raise PantryError("La IA no devolvió un menú que pueda leer; prueba otra vez.")


def _format(meals):
    shape = ", ".join(f'"{m}": DISH' for m in meals)
    return _FORMAT.replace("MEALSHAPE", shape)


_FORMAT = (
    'Responde SOLO con JSON: {"days": [{"date": "YYYY-MM-DD", "meals": {MEALSHAPE}}]} donde DISH = '
    '{"name": str, "kcal": number, "protein_g": number, "ingredients": [{"name": str, "quantity": number, '
    '"unit": "ud|g|kg|ml|L|paquete|lata|botella|bolsa", "category": una de ' + ", ".join(service.CATEGORIES) + '}]}. '
    "Cantidades para las raciones indicadas; nombres de ingredientes simples (huevos, pechuga de pollo, arroz) sin marcas. "
    "No incluyas agua, sal, pimienta ni especias básicas. Usa 'ud' para lo que se cuenta (huevos, plátanos, latas) y 'g' o 'ml' para el resto."
)


def generate_week(household_id, start, days=7, people=1, kcal_goal=2500, meals=DEFAULT_MEALS):
    """Fill `days` days from `start` with the chosen meals. Replaces everything planned for those days."""
    meals = tuple(m for m in MEALS if m in meals) or DEFAULT_MEALS
    start = _date.fromisoformat(_iso(start))
    dates = [(start + timedelta(days=i)).isoformat() for i in range(days)]
    prompt = (
        f"Días: {', '.join(dates)}. Comidas a planificar cada día: {', '.join(meals)} (solo esas). Raciones: {people} persona(s). "
        f"Calorías de CADA plato (no del día): {_targets(meals, kcal_goal)}. Los desayunos, rápidos (menos de 10 minutos) y pueden "
        "repetirse 2-3 veces en la semana; la cena, más completa.\n"
        f"En casa hay: {_pantry_text(household_id)}.\n" + _format(meals))
    data = _ask(prompt, 7000)
    rows = []
    for day in data.get("days", []):
        d = str(day.get("date"))
        if d not in dates:
            continue
        for meal in meals:
            slot = _slot(d, meal, (day.get("meals") or {}).get(meal) or {})
            if slot:
                rows.append(slot)
    if not rows:
        raise PantryError("No he conseguido un menú esta vez; prueba otra vez.")
    for d in dates:  # replace the days we planned (including meals of an older menu that are no longer wanted)
        for meal in MEALS:
            repo.delete_plan_slot(household_id, d, meal)
    repo.save_plan_rows(household_id, rows)
    return len(rows)


def regenerate_slot(household_id, date, meal, people=1, kcal_goal=2500):
    if meal not in MEALS:
        raise PantryError("Momento no válido.")
    current = {r["meal"]: r["dish"] for r in repo.plan_rows(household_id, date, date)}
    prompt = (
        f"Propón UN plato para {meal} del {date} ({people} persona(s), {_targets([meal], kcal_goal)}). "
        f"Que no se parezca a: {', '.join(current.values()) or 'nada'}. En casa hay: {_pantry_text(household_id)}.\n"
        'Responde SOLO con JSON: {"name": str, "kcal": number, "protein_g": number, "ingredients": [{"name": str, "quantity": number, '
        '"unit": "ud|g|kg|ml|L|paquete|lata|botella|bolsa", "category": str}]}')
    slot = _slot(date, meal, _ask(prompt, 2000))
    if not slot:
        raise PantryError("No he conseguido otra idea; prueba otra vez.")
    repo.save_plan_rows(household_id, [slot])


def get_plan(household_id, start, end):
    out = []
    for r in repo.plan_rows(household_id, _iso(start), _iso(end)):
        out.append({"date": r["date"], "meal": r["meal"], "dish": r["dish"], "kcal": r["kcal"], "protein_g": r["protein_g"],
                    "ingredients": json.loads(r["ingredients"] or "[]")})
    return out


def delete_slot(household_id, date, meal):
    if not repo.delete_plan_slot(household_id, date, meal):
        raise PantryError("Ese plato ya no está en el menú.")


def shopping_preview(household_id, start, end):
    """What the planned dishes need, minus what is at home. Lines are ready to tick and add to the list."""
    need = {}
    for slot in get_plan(household_id, start, end):
        for i in slot["ingredients"]:
            key = (" ".join(sorted(service._tokens(i["name"]))) or i["name"].lower(), i["unit"])
            row = need.setdefault(key, {"name": i["name"], "unit": i["unit"], "needed": 0.0, "category": i["category"]})
            row["needed"] = round(row["needed"] + i["quantity"], 2)
    lines = list(need.values())
    matches = service.match_items(household_id, [l["name"] for l in lines])
    items = {i["item_id"]: i for i in repo.items(household_id)}
    for line, m in zip(lines, matches):
        item = items[m["item_id"]] if m else None
        line.update(item_id=item["item_id"] if item else None, have=item["quantity"] if item else 0,
                    have_unit=item["unit"] if item else None, on_list=bool(item and item["on_list"]))
        if item is None:
            line.update(to_buy=line["needed"], status="falta", checked=True)
        elif item["unit"] == line["unit"]:
            short = round(max(0.0, line["needed"] - item["quantity"]), 2)
            line.update(to_buy=short, status="falta" if short else "suficiente", checked=short > 0)
        else:  # different units (g vs paquete...): we cannot compare, the person decides
            line.update(to_buy=1, status="revisar", checked=False)
    return sorted(lines, key=lambda l: (l["category"], l["name"].lower()))


def apply_shopping(household_id, lines):
    """Put ticked lines on the shopping list: existing products get on the list, new ones are created."""
    added = []
    for l in lines:
        to_buy = float(l.get("to_buy") or 1)
        if l.get("item_id"):
            service.set_list(household_id, l["item_id"], True, to_buy)
        else:
            service.save_item(household_id, {"name": l["name"], "category": l.get("category") or "Otros", "unit": l.get("unit") or "ud",
                                             "quantity": 0, "on_list": True, "to_buy": to_buy})
        added.append(l["name"])
    return {"added": added}
