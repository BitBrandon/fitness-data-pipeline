"""Monster Finanzas rules: validation, subscriptions, auto-categories and the home dashboard.

Amounts are euros with sign: negative = money out (gasto), positive = money in (ingreso).
Categories of kind "traspaso" (moving money between own accounts) never count as spending or income.
"""

import re
import uuid
from calendar import monthrange
from datetime import date, datetime, timedelta

from src.storage import finance as repo
from src.training.service import LOCAL_TZ

ACCOUNT_KINDS = ("corriente", "ahorro", "efectivo", "tarjeta", "inversion")
CATEGORY_KINDS = ("gasto", "ingreso", "traspaso")
PERIODS = {"semanal": 52 / 12, "mensual": 1, "trimestral": 1 / 3, "semestral": 1 / 6, "anual": 1 / 12}
SOURCES = ("manual", "import", "suscripcion")

# (id, name, kind, lucide icon name)
DEFAULT_CATEGORIES = [
    ("vivienda", "Vivienda y facturas", "gasto", "House"),
    ("supermercado", "Supermercado", "gasto", "ShoppingCart"),
    ("restaurantes", "Restaurantes y comida fuera", "gasto", "UtensilsCrossed"),
    ("transporte", "Transporte y coche", "gasto", "Car"),
    ("suscripciones", "Suscripciones", "gasto", "Repeat"),
    ("ocio", "Ocio y viajes", "gasto", "PartyPopper"),
    ("salud", "Salud y deporte", "gasto", "HeartPulse"),
    ("ropa", "Ropa y cuidado personal", "gasto", "Shirt"),
    ("compras", "Compras y tecnología", "gasto", "Package"),
    ("regalos", "Regalos", "gasto", "Gift"),
    ("otros", "Otros gastos", "gasto", "CircleDashed"),
    ("nomina", "Nómina", "ingreso", "Briefcase"),
    ("otros_ingresos", "Otros ingresos", "ingreso", "PiggyBank"),
    ("traspaso", "Traspaso entre cuentas", "traspaso", "ArrowLeftRight"),
]

# Words in a bank concept → category (first match wins). Past choices win over these.
KEYWORDS = [
    ("supermercado", ("mercadona", "lidl", "carrefour", "aldi", "alcampo", "eroski", "consum", "dia ",
                      "supermercado", "hipercor", "bonpreu", "gadis", "froiz", "ahorramas", "caprabo")),
    ("restaurantes", ("restaurante", "bar ", "cafeteria", "mcdonald", "burger king", "telepizza", "domino",
                      "glovo", "just eat", "uber eats", "kfc", "foster", "100 montaditos", "starbucks")),
    ("suscripciones", ("netflix", "spotify", "hbo", "disney", "prime video", "amazon prime", "apple.com",
                       "youtube", "playstation", "xbox", "nintendo", "dazn", "movistar plus", "icloud", "chatgpt",
                       "claude", "anthropic", "google one", "patreon")),
    ("transporte", ("repsol", "cepsa", "galp", "gasolinera", "renfe", "metro", "emt", "uber", "cabify",
                    "bolt", "parking", "autopista", "peaje", "itv", "taller", "bp ")),
    ("vivienda", ("alquiler", "hipoteca", "iberdrola", "endesa", "naturgy", "totalenergies", "agua", "comunidad",
                  "ibi", "seguro hogar", "vodafone", "movistar", "orange", "digi", "yoigo", "masmovil", "pepephone")),
    ("salud", ("farmacia", "clinica", "dentista", "hospital", "gimnasio", "basic fit", "decathlon")),
    ("ropa", ("zara", "primark", "h&m", "pull&bear", "bershka", "mango", "springfield", "peluqueria", "druni")),
    ("compras", ("amazon", "aliexpress", "pccomponentes", "mediamarkt", "fnac", "ikea", "leroy merlin")),
    ("nomina", ("nomina", "nómina", "salario")),
    ("traspaso", ("traspaso", "transferencia interna")),
]


class FinanceError(ValueError):
    """Invalid input; the API turns it into a 400 with this message (in Spanish)."""


def today():
    return datetime.now(LOCAL_TZ).date()


def new_id(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _money(value, field, required=True, allow_negative=True):
    if value is None or value == "":
        if required:
            raise FinanceError(f"Falta {field}.")
        return None
    try:
        number = round(float(value), 2)
    except (TypeError, ValueError):
        raise FinanceError(f"Importe no válido en {field}.")
    if not allow_negative and number < 0:
        raise FinanceError(f"{field} no puede ser negativo.")
    if abs(number) > 10_000_000:
        raise FinanceError(f"{field} fuera de rango.")
    return number


def _date(value, field="la fecha"):
    try:
        return date.fromisoformat(str(value)[:10]).isoformat()
    except (TypeError, ValueError):
        raise FinanceError(f"Fecha no válida en {field}.")


def _text(value, field, maximum=120, required=True):
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    if required and not text:
        raise FinanceError(f"Falta {field}.")
    return text[:maximum] or None


def _id(value, prefix):
    value = str(value or "")
    if not value:
        return new_id(prefix)
    if not re.fullmatch(r"[A-Za-z0-9_-]{3,64}", value):
        raise FinanceError("Identificador no válido.")
    return value


# ── Setup ─────────────────────────────────────────────────────────────────────

def household(username):
    return repo.household_of(username)


def ensure_setup(household_id):
    """First visit: default categories."""
    if not repo.list_rows("fin_categories", household_id, "position"):
        repo.save_rows("fin_categories", household_id, [
            {"category_id": cid, "name": name, "kind": kind, "icon": icon, "budget_monthly": None, "position": i}
            for i, (cid, name, kind, icon) in enumerate(DEFAULT_CATEGORIES)])


def ensure_category(household_id, category_id, name, icon):
    """Make sure an expense category exists (older households were created before it was a default)."""
    if not repo.get_row("fin_categories", household_id, category_id):
        repo.save_rows("fin_categories", household_id, [
            {"category_id": category_id, "name": name, "kind": "gasto", "icon": icon, "budget_monthly": None, "position": 50}])


def categories(household_id):
    ensure_setup(household_id)
    return repo.list_rows("fin_categories", household_id, "position, name")


def accounts(household_id):
    """Accounts with their current balance."""
    totals = repo.balances(household_id)
    rows = repo.list_rows("fin_accounts", household_id, "position, name")
    for a in rows:
        a["archived"] = bool(a["archived"])
        a["balance"] = round((a["initial_balance"] or 0) + totals.get(a["account_id"], 0), 2)
    return rows


# ── Saving things ─────────────────────────────────────────────────────────────

def save_account(household_id, p):
    kind = p.get("kind") or "corriente"
    if kind not in ACCOUNT_KINDS:
        raise FinanceError("Tipo de cuenta no válido.")
    row = {"account_id": _id(p.get("account_id"), "acc"), "name": _text(p.get("name"), "el nombre", 60),
           "kind": kind, "owner": _text(p.get("owner"), "el titular", 40, required=False) or "comun",
           "initial_balance": _money(p.get("initial_balance") or 0, "el saldo inicial"),
           "position": int(p.get("position") or 0), "archived": 1 if p.get("archived") else 0}
    repo.save_rows("fin_accounts", household_id, [row])
    return row["account_id"]


def save_category(household_id, p):
    kind = p.get("kind") or "gasto"
    if kind not in CATEGORY_KINDS:
        raise FinanceError("Tipo de categoría no válido.")
    row = {"category_id": _id(p.get("category_id"), "cat"), "name": _text(p.get("name"), "el nombre", 40),
           "kind": kind, "icon": _text(p.get("icon"), "el icono", 40, required=False) or "Tag",
           "budget_monthly": _money(p.get("budget_monthly"), "el presupuesto", required=False, allow_negative=False),
           "position": int(p.get("position") or 99)}
    repo.save_rows("fin_categories", household_id, [row])
    return row["category_id"]


def _check_refs(household_id, account_id, category_id):
    if not account_id or not repo.get_row("fin_accounts", household_id, account_id):
        raise FinanceError("Cuenta no encontrada.")
    if category_id and not repo.get_row("fin_categories", household_id, category_id):
        raise FinanceError("Categoría no encontrada.")


def save_movement(household_id, username, p):
    _check_refs(household_id, p.get("account_id"), p.get("category_id"))
    amount = _money(p.get("amount"), "el importe")
    if amount == 0:
        raise FinanceError("El importe no puede ser 0.")
    existing = repo.get_row("fin_movements", household_id, p["movement_id"]) if p.get("movement_id") else None
    row = {"movement_id": _id(p.get("movement_id"), "mov"), "account_id": p["account_id"],
           "date": _date(p.get("date")), "amount": amount, "concept": _text(p.get("concept"), "el concepto"),
           "category_id": p.get("category_id") or None,
           "paid_by": _text(p.get("paid_by"), "quién pagó", 40, required=False) or username,
           "note": _text(p.get("note"), "la nota", 300, required=False),
           "source": (existing or {}).get("source") or (p.get("source") if p.get("source") in SOURCES else "manual"),
           "import_hash": (existing or {}).get("import_hash"),
           "created_at": (existing or {}).get("created_at") or datetime.now(LOCAL_TZ).replace(tzinfo=None).isoformat()}
    repo.save_rows("fin_movements", household_id, [row])
    return row["movement_id"]


def add_months(d, months):
    m = d.month - 1 + months
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(d.day, monthrange(y, m)[1]))


def next_charge(d, period):
    if period == "semanal":
        return d + timedelta(days=7)
    return add_months(d, {"mensual": 1, "trimestral": 3, "semestral": 6, "anual": 12}[period])


def save_subscription(household_id, p):
    period = p.get("period") or "mensual"
    if period not in PERIODS:
        raise FinanceError("Frecuencia no válida.")
    if p.get("account_id") or p.get("category_id"):
        if p.get("account_id") and not repo.get_row("fin_accounts", household_id, p["account_id"]):
            raise FinanceError("Cuenta no encontrada.")
        if p.get("category_id") and not repo.get_row("fin_categories", household_id, p["category_id"]):
            raise FinanceError("Categoría no encontrada.")
    row = {"sub_id": _id(p.get("sub_id"), "sub"), "name": _text(p.get("name"), "el nombre", 60),
           "amount": _money(p.get("amount"), "el importe", allow_negative=False), "period": period,
           "next_date": _date(p.get("next_date"), "la próxima fecha"),
           "account_id": p.get("account_id") or None, "category_id": p.get("category_id") or "suscripciones",
           "active": 0 if p.get("active") is False else 1}
    repo.save_rows("fin_subscriptions", household_id, [row])
    return row["sub_id"]


def subscriptions(household_id):
    """Subscriptions with their monthly equivalent; past charge dates move forward."""
    rows, rolled = repo.list_rows("fin_subscriptions", household_id, "next_date, name"), []
    t = today()
    for s in rows:
        d = date.fromisoformat(s["next_date"])
        while d < t:
            d = next_charge(d, s["period"])
        if d.isoformat() != s["next_date"]:
            s["next_date"] = d.isoformat()
            rolled.append({k: v for k, v in s.items() if k != "household_id"})
        s["active"] = bool(s["active"])
        s["monthly"] = round(s["amount"] * PERIODS[s["period"]], 2)
    if rolled:
        repo.save_rows("fin_subscriptions", household_id, rolled)
    return sorted(rows, key=lambda s: (not s["active"], s["next_date"]))


def save_goal(household_id, p):
    row = {"goal_id": _id(p.get("goal_id"), "goal"), "name": _text(p.get("name"), "el nombre", 60),
           "target": _money(p.get("target"), "el objetivo", allow_negative=False),
           "saved": _money(p.get("saved") or 0, "lo ahorrado", allow_negative=False),
           "deadline": _date(p["deadline"], "la fecha límite") if p.get("deadline") else None,
           "position": int(p.get("position") or 0)}
    if not row["target"]:
        raise FinanceError("El objetivo tiene que ser mayor que 0.")
    repo.save_rows("fin_goals", household_id, [row])
    return row["goal_id"]


def guess_category(concept, learned):
    c = (concept or "").lower()
    if c in learned:
        return learned[c]
    padded = f" {c} "
    for category_id, words in KEYWORDS:
        if any(w in padded for w in words):
            return category_id
    return None


# ── Dashboard ─────────────────────────────────────────────────────────────────

def _month_range(d):
    start = d.replace(day=1)
    return start, start.replace(day=monthrange(d.year, d.month)[1])


def dashboard(household_id):
    ensure_setup(household_id)
    t = today()
    cats = {c["category_id"]: c for c in categories(household_id)}
    is_transfer = lambda m: m["category_id"] and cats.get(m["category_id"], {}).get("kind") == "traspaso"

    start, end = _month_range(t)
    prev_start, prev_end = _month_range(start - timedelta(days=1))
    six_start = add_months(start, -5)
    rows = [m for m in repo.movements(household_id, start=six_start.isoformat(), limit=100_000) if not is_transfer(m)]

    def spent(a, b):
        return round(-sum(m["amount"] for m in rows if m["amount"] < 0 and a <= m["date"] <= b), 2)

    def income(a, b):
        return round(sum(m["amount"] for m in rows if m["amount"] > 0 and a <= m["date"] <= b), 2)

    s, e, ps, pe = start.isoformat(), t.isoformat(), prev_start.isoformat(), prev_end.isoformat()
    same_day_prev = min(t.day, prev_end.day)
    month = {"spent": spent(s, e), "income": income(s, e)}
    month["saved"] = round(month["income"] - month["spent"], 2)
    prev = {"spent": spent(ps, pe), "income": income(ps, pe),
            "spent_same_period": spent(ps, prev_start.replace(day=same_day_prev).isoformat())}

    # Cumulative spending per day: this month vs last month
    def cumulative(a, last_day):
        out, total = [], 0.0
        for day in range(1, last_day + 1):
            ds = a.replace(day=day).isoformat()
            total += -sum(m["amount"] for m in rows if m["amount"] < 0 and m["date"] == ds)
            out.append(round(total, 2))
        return out
    daily = [{"day": d + 1, "this": v, "prev": None} for d, v in enumerate(cumulative(start, t.day))]
    prev_cum = cumulative(prev_start, prev_end.day)
    for i, v in enumerate(prev_cum):
        if i < len(daily):
            daily[i]["prev"] = v
        else:
            daily.append({"day": i + 1, "this": None, "prev": v})

    by_category = {}
    for m in rows:
        if m["amount"] < 0 and s <= m["date"] <= e:
            key = m["category_id"] or "sin_categoria"
            by_category[key] = round(by_category.get(key, 0) - m["amount"], 2)
    category_rows = sorted(
        ({"category_id": k, "name": cats.get(k, {}).get("name", "Sin categoría"), "icon": cats.get(k, {}).get("icon", "CircleHelp"),
          "spent": v, "budget": cats.get(k, {}).get("budget_monthly")} for k, v in by_category.items()),
        key=lambda r: -r["spent"])
    for c in cats.values():  # budgets with nothing spent yet still show
        if c["budget_monthly"] and c["category_id"] not in by_category:
            category_rows.append({"category_id": c["category_id"], "name": c["name"], "icon": c["icon"], "spent": 0, "budget": c["budget_monthly"]})

    months = []
    for i in range(5, -1, -1):
        a, b = _month_range(add_months(start, -i))
        months.append({"month": a.isoformat()[:7], "spent": spent(a.isoformat(), b.isoformat()),
                       "income": income(a.isoformat(), b.isoformat())})

    subs = subscriptions(household_id)
    active = [x for x in subs if x["active"]]
    horizon = (t + timedelta(days=30)).isoformat()
    accs = [a for a in accounts(household_id) if not a["archived"]]
    return {
        "today": t.isoformat(),
        "balance": round(sum(a["balance"] for a in accs), 2),
        "accounts": accs,
        "month": month, "prev_month": prev,
        "fixed_monthly": round(sum(x["monthly"] for x in active), 2),
        "upcoming": [x for x in active if x["next_date"] <= horizon][:6],
        "daily": daily, "by_category": category_rows, "months": months,
        "goals": repo.list_rows("fin_goals", household_id, "position, name"),
        "members": repo.members(household_id),
    }
