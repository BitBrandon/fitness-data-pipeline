"""Shopping list + pantry: one table of products with how many are at home and whether
they are on the list. Shared by the household (same as Monster Finanzas).

- Buying: tick items in the shop, "finish" adds what was bought to the pantry.
- Using: -1 at home, or "consume" from the meal log (Monster Fit), which also logs the food.
- Below the minimum → back on the list automatically.
"""

import json
import re
import uuid
from datetime import datetime

from src.nutrition import service as nutrition
from src.storage import pantry as repo
from src.training.service import LOCAL_TZ

UNITS = ("ud", "paquete", "g", "kg", "ml", "L", "lata", "botella", "bolsa")
CATEGORIES = ("Frutas y verduras", "Carne y pescado", "Lácteos y huevos", "Panadería", "Despensa",
              "Congelados", "Bebidas", "Snacks y dulces", "Comida preparada", "Limpieza", "Higiene", "Mascotas", "Hogar", "Otros")

# Pantry section → Finanzas expense category (id, name, icon)
_SUPER = ("supermercado", "Supermercado", "ShoppingCart")
FINANCE_CATEGORY = {
    "Limpieza": ("hogar", "Hogar y limpieza", "House"), "Hogar": ("hogar", "Hogar y limpieza", "House"),
    "Higiene": ("ropa", "Ropa y cuidado personal", "Shirt"),
    "Mascotas": ("mascotas", "Mascotas", "PawPrint"),
}
GROUP_NAME = {"supermercado": "Alimentación", "hogar": "Hogar y limpieza", "ropa": "Higiene", "mascotas": "Mascotas"}


class PantryError(ValueError):
    """Invalid input; the API turns it into a 400 with this message (in Spanish)."""


def _now():
    return datetime.now(LOCAL_TZ).replace(tzinfo=None, microsecond=0).isoformat()


def _num(value, field, required=False, minimum=0.0):
    if value is None or value == "":
        if required:
            raise PantryError(f"Falta {field}.")
        return None
    try:
        n = round(float(value), 2)
    except (TypeError, ValueError):
        raise PantryError(f"Valor no válido en {field}.")
    if n < minimum or n > 100_000:
        raise PantryError(f"{field} fuera de rango.")
    return n


def days_left(item):
    """Days until the product expires (negative = already expired), None without a date."""
    if not item.get("expires"):
        return None
    try:
        return (datetime.strptime(item["expires"], "%Y-%m-%d").date() - datetime.now(LOCAL_TZ).date()).days
    except ValueError:
        return None


def _public(item):
    item = {k: v for k, v in item.items() if k != "household_id"}
    item["days_left"] = days_left(item)
    item["on_list"], item["checked"] = bool(item["on_list"]), bool(item["checked"])
    item["low"] = item["min_quantity"] is not None and item["quantity"] <= item["min_quantity"]
    return item


def list_items(household_id):
    return [_public(i) for i in repo.items(household_id)]


def _get(household_id, item_id):
    item = repo.get(household_id, item_id)
    if not item:
        raise PantryError("Producto no encontrado.")
    return item


def _expires(value):
    if not value:
        return None
    try:
        return datetime.strptime(str(value)[:10], "%Y-%m-%d").date().isoformat()
    except ValueError:
        raise PantryError("La fecha de caducidad no es válida.")


def expiring(household_id, within_days=5):
    """Products at home that expire soon (or already did), soonest first."""
    rows = [(days_left(i), i) for i in repo.items(household_id) if i["quantity"] > 0]
    return [{"name": i["name"], "days_left": d, "quantity": i["quantity"], "unit": i["unit"]}
            for d, i in sorted((r for r in rows if r[0] is not None and r[0] <= within_days), key=lambda r: r[0])]


def save_item(household_id, p):
    item_id = str(p.get("item_id") or f"it_{uuid.uuid4().hex[:12]}")
    if not re.fullmatch(r"[A-Za-z0-9_-]{3,64}", item_id):
        raise PantryError("Identificador no válido.")
    name = re.sub(r"\s+", " ", str(p.get("name") or "")).strip()
    if not name:
        raise PantryError("El producto necesita un nombre.")
    unit = p.get("unit") or "ud"
    if unit not in UNITS:
        raise PantryError("Unidad no válida.")
    category = p.get("category") or "Otros"
    if category not in CATEGORIES:
        raise PantryError("Categoría no válida.")
    if any(i["name"].lower() == name.lower() and i["item_id"] != item_id for i in repo.items(household_id)):
        raise PantryError(f"Ya tienes «{name}» en la despensa.")
    old = repo.get(household_id, item_id) or {}
    row = {
        "item_id": item_id, "name": name[:80], "category": category, "unit": unit,
        "quantity": _num(p.get("quantity", old.get("quantity", 0)) or 0, "la cantidad"),
        "min_quantity": _num(p.get("min_quantity"), "el mínimo"),
        "on_list": 1 if p.get("on_list", old.get("on_list")) else 0,
        "to_buy": _num(p.get("to_buy", old.get("to_buy")) or 1, "lo que hay que comprar", minimum=0.01),
        "checked": 1 if old.get("checked") else 0,
        "grams_per_unit": _num(p.get("grams_per_unit"), "los gramos por unidad"),
        "kcal_per_unit": _num(p.get("kcal_per_unit"), "las calorías por unidad"),
        "protein_per_unit": _num(p.get("protein_per_unit"), "la proteína"),
        "carbs_per_unit": _num(p.get("carbs_per_unit"), "los hidratos"),
        "fat_per_unit": _num(p.get("fat_per_unit"), "la grasa"),
        "code": (str(p["code"])[:32] if p.get("code") else None),
        "price": _num(p.get("price", old.get("price")), "el precio"),
        "expires": _expires(p.get("expires", old.get("expires"))),
        "last_bought": old.get("last_bought"), "updated_at": _now(),
    }
    repo.save(household_id, [row])
    return item_id


def _auto_list(item):
    """Below the minimum → on the shopping list (keeps what the user asked to buy)."""
    if item["min_quantity"] is not None and item["quantity"] <= item["min_quantity"] and not item["on_list"]:
        item["on_list"] = 1
        item["to_buy"] = max(item["to_buy"] or 1, round(item["min_quantity"] - item["quantity"] + 1, 2))
        return True
    return False


def adjust(household_id, item_id, delta):
    item = _get(household_id, item_id)
    delta = _num(delta, "la cantidad", required=True, minimum=-100_000)
    item["quantity"] = max(0.0, round(item["quantity"] + delta, 2))
    added = _auto_list(item)
    item["updated_at"] = _now()
    repo.save(household_id, [item])
    return {"item": _public(item), "added_to_list": added}


def set_list(household_id, item_id, on_list, to_buy=None):
    item = _get(household_id, item_id)
    item["on_list"] = 1 if on_list else 0
    if to_buy is not None:
        item["to_buy"] = _num(to_buy, "lo que hay que comprar", required=True, minimum=0.01)
    if not on_list:
        item["checked"] = 0
    item["updated_at"] = _now()
    repo.save(household_id, [item])
    return _public(item)


def set_checked(household_id, item_id, checked):
    item = _get(household_id, item_id)
    item["checked"] = 1 if checked and item["on_list"] else 0
    repo.save(household_id, [item])
    return _public(item)


def _tokens(text):
    import unicodedata
    folded = unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()
    return {t for t in re.findall(r"[a-z0-9]+", folded) if len(t) > 2}


def match_items(household_id, names):
    """For each name read from a ticket, the pantry product it most likely is (or None).
    Tickets abbreviate, so a word counts if one starts with the other («ent» ~ «entera»)."""
    items = [(i, _tokens(i["name"])) for i in repo.items(household_id)]
    out = []
    for name in names:
        want, best, best_score = _tokens(name), None, 0.0
        for item, have in items:
            if not want or not have:
                continue
            hits = sum(1 for w in want if any(w.startswith(h) or h.startswith(w) for h in have))
            score = hits / max(len(want), len(have))
            if score > best_score:
                best, best_score = item, score
        out.append({"item_id": best["item_id"], "name": best["name"]} if best and best_score >= 0.5 else None)
    return out


def apply_receipt(household_id, username, lines, account_id=None, date=None):
    """A reviewed ticket: stock goes up (existing product) or the product is created, prices are
    remembered, the bought products leave the shopping list, and with an account the spending
    goes to Finanzas. lines = [{item_id|None, name, quantity, total, category}]."""
    date = date or datetime.now(LOCAL_TZ).date().isoformat()
    updated, created, expense_lines = [], [], []
    by_name = {i["name"].lower(): i for i in repo.items(household_id)}
    for line in lines:
        qty_ = _num(line.get("quantity") or 1, "las unidades", minimum=0.01)
        total = _num(line.get("total"), "el importe")
        item = repo.get(household_id, line["item_id"]) if line.get("item_id") else by_name.get(str(line.get("name", "")).strip().lower())
        if item is None:
            item_id = save_item(household_id, {"name": line.get("name"), "category": line.get("category") or "Otros",
                                               "quantity": 0})
            item = repo.get(household_id, item_id)
            created.append(item["name"])
        else:
            updated.append(item["name"])
        item["quantity"] = round(item["quantity"] + qty_, 2)
        if total:
            item["price"] = round(total / qty_, 2)
            expense_lines.append({"item_id": item["item_id"], "amount": total})
        item.update(on_list=0, checked=0, to_buy=1, last_bought=date, updated_at=_now())
        repo.save(household_id, [item])
        by_name[item["name"].lower()] = item
    expenses = record_expense(household_id, username, expense_lines, account_id, date) if account_id and expense_lines else []
    return {"updated": updated, "created": created, "expenses": expenses}


def _template_public(t):
    return {"template_id": t["template_id"], "name": t["name"], "items": json.loads(t["items"] or "[]")}


def list_templates(household_id):
    return [_template_public(t) for t in repo.templates(household_id)]


def save_template(household_id, p):
    """Remember a list of products (with how many to buy) to load again with one tap."""
    name = re.sub(r"\s+", " ", str(p.get("name") or "")).strip()
    if not name:
        raise PantryError("La lista necesita un nombre.")
    template_id = str(p.get("template_id") or f"tp_{uuid.uuid4().hex[:12]}")
    if not re.fullmatch(r"[A-Za-z0-9_-]{3,64}", template_id):
        raise PantryError("Identificador no válido.")
    known = {i["item_id"] for i in repo.items(household_id)}
    items = [{"item_id": i["item_id"], "to_buy": _num(i.get("to_buy") or 1, "la cantidad", minimum=0.01)}
             for i in p.get("items") or [] if i.get("item_id") in known]
    if not items:
        raise PantryError("La lista no tiene productos.")
    repo.save_template(household_id, {"template_id": template_id, "name": name[:60],
                                      "items": json.dumps(items), "updated_at": _now()})
    return template_id


def apply_template(household_id, template_id):
    """Put every product of the saved list on the shopping list (skipping any that were deleted)."""
    t = repo.get_template(household_id, template_id)
    if not t:
        raise PantryError("Lista no encontrada.")
    rows, added = {i["item_id"]: i for i in repo.items(household_id)}, []
    for entry in json.loads(t["items"] or "[]"):
        item = rows.get(entry["item_id"])
        if item:
            item.update(on_list=1, checked=0, to_buy=entry["to_buy"], updated_at=_now())
            added.append(item)
    repo.save(household_id, added)
    return {"added": [i["name"] for i in added]}


def record_expense(household_id, username, lines, account_id, date=None):
    """Write what was spent into Monster Finanzas: one expense per kind of product
    (food, pets, home, hygiene). lines = [{"item_id", "amount"}] with the total paid per product;
    the price is remembered as the product's last price. Returns the list of expenses created."""
    from src.finance import service as finance  # late import: Finanzas is a separate module
    date = date or datetime.now(LOCAL_TZ).date().isoformat()
    groups = {}
    for line in lines:
        amount = _num(line.get("amount"), "el importe")
        if not amount:
            continue
        item = _get(household_id, line["item_id"])
        cat = FINANCE_CATEGORY.get(item["category"], _SUPER)
        groups.setdefault(cat, []).append((item["name"], amount))
    created = []
    for cat, parts in groups.items():
        finance.ensure_category(household_id, *cat)
        total = round(sum(a for _, a in parts), 2)
        try:
            finance.save_movement(household_id, username, {
                "account_id": account_id, "date": date, "amount": -total, "category_id": cat[0],
                "concept": f"Compra: {GROUP_NAME.get(cat[0], cat[1])}",
                "note": ", ".join(f"{n} {a:g} €" for n, a in parts)[:300], "source": "manual"})
        except finance.FinanceError as e:
            raise PantryError(str(e))
        created.append({"category": cat[1], "amount": total})
    return created


def finish_shopping(household_id, username=None, prices=None, account_id=None):
    """Everything ticked goes into the pantry and leaves the list.
    prices = {item_id: price per unit}; with an account, the spending is also written in Finanzas."""
    bought, today = [], datetime.now(LOCAL_TZ).date().isoformat()
    prices, lines = prices or {}, []
    rows = repo.items(household_id)
    for item in rows:
        if item["on_list"] and item["checked"]:
            count = item["to_buy"] or 1
            if prices.get(item["item_id"]) is not None:
                item["price"] = _num(prices[item["item_id"]], "el precio")
            if item.get("price"):
                lines.append({"item_id": item["item_id"], "amount": round(item["price"] * count, 2)})
            item["quantity"] = round(item["quantity"] + count, 2)
            item.update(on_list=0, checked=0, to_buy=1, last_bought=today, updated_at=_now())
            bought.append(item)
    if lines and account_id:
        expenses = record_expense(household_id, username, lines, account_id, today)  # before saving: nothing changes if it fails
    else:
        expenses = []
    repo.save(household_id, bought)
    return {"bought": [i["name"] for i in bought], "expenses": expenses}


def consume(household_id, username, item_id, amount, date, meal, kcal=None, deduct=True, grams=None):
    """Eat something from the pantry: log it in Monster Fit's meals and take it out of stock.
    With `grams` the amount is given by weight (50 g of a 500 g packet = 0.1 packets)."""
    item = _get(household_id, item_id)
    by_weight = grams is not None
    if by_weight:
        grams = _num(grams, "los gramos", required=True, minimum=0.1)
        if item["unit"] in ("g", "ml"):
            amount = grams
        elif item["grams_per_unit"]:
            amount = grams / item["grams_per_unit"]
        else:
            raise PantryError(f"No sé cuántos gramos tiene una unidad de «{item['name']}»: indícalo en la despensa (editar el producto).")
    amount = _num(amount, "la cantidad", required=True, minimum=0.0001) if by_weight else _num(amount, "la cantidad", required=True, minimum=0.01)
    per = lambda key: None if item[key] is None else round(item[key] * amount, 1)
    total_kcal = per("kcal_per_unit") if kcal is None else _num(kcal, "las calorías", required=True)
    if by_weight and item["unit"] not in ("g", "ml"):
        amount = round(amount, 4)
    if total_kcal is None:
        raise PantryError(f"«{item['name']}» no tiene calorías por unidad: indícalas.")
    eaten = grams if by_weight else per("grams_per_unit")
    if eaten is None and item["unit"] in ("g", "ml"):
        eaten = amount
    unit = "" if item["unit"] == "ud" else f" {item['unit']}"
    entry_id = nutrition.save_entry(username, {
        "entry_id": f"f_{uuid.uuid4().hex[:16]}", "date": date, "meal": meal,
        "name": f"{item['name']}" + (f" × {grams:g} g" if by_weight and item["unit"] not in ("g", "ml") else f" × {amount:g}{unit}" if amount != 1 or unit else ""),
        "grams": eaten, "kcal": total_kcal, "protein_g": per("protein_per_unit"), "carbs_g": per("carbs_per_unit"),
        "fat_g": per("fat_per_unit"), "source": "despensa", "code": item["code"],
    })
    if not deduct:  # e.g. 2 slices of a packet of cheese: log the meal, leave the stock alone
        return {"entry_id": entry_id, "item": _public(item), "added_to_list": False}
    result = adjust(household_id, item_id, -amount)
    return {"entry_id": entry_id, **result}
