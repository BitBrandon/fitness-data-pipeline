"""SQLite access for the shopping list + pantry (table pantry_items), scoped to a household."""

from src.storage import db

_COLUMNS = db.TABLES["pantry_items"][0]


def items(household_id):
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM pantry_items WHERE household_id = ? ORDER BY category, name COLLATE NOCASE", [household_id])]


def get(household_id, item_id):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM pantry_items WHERE household_id = ? AND item_id = ?",
                           [household_id, item_id]).fetchone()
    return dict(row) if row else None


def save(household_id, rows):
    with db.connect() as conn:
        for row in rows:
            row = {**row, "household_id": household_id}
            cols = [c for c in _COLUMNS if c in row]
            conn.execute(f"INSERT OR REPLACE INTO pantry_items ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                         [row[c] for c in cols])


def delete(household_id, item_id):
    with db.connect() as conn:
        return conn.execute("DELETE FROM pantry_items WHERE household_id = ? AND item_id = ?",
                            [household_id, item_id]).rowcount


def templates(household_id):
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM shopping_templates WHERE household_id = ? ORDER BY name COLLATE NOCASE", [household_id])]


def get_template(household_id, template_id):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM shopping_templates WHERE household_id = ? AND template_id = ?",
                           [household_id, template_id]).fetchone()
    return dict(row) if row else None


def save_template(household_id, row):
    row = {**row, "household_id": household_id}
    cols = db.TABLES["shopping_templates"][0]
    with db.connect() as conn:
        conn.execute(f"INSERT OR REPLACE INTO shopping_templates ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                     [row[c] for c in cols])


def delete_template(household_id, template_id):
    with db.connect() as conn:
        return conn.execute("DELETE FROM shopping_templates WHERE household_id = ? AND template_id = ?",
                            [household_id, template_id]).rowcount


# ── Weekly menu ───────────────────────────────────────────────────────────────

def plan_rows(household_id, start, end):
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM meal_plan WHERE household_id = ? AND date >= ? AND date <= ? ORDER BY date, CASE meal WHEN 'desayuno' THEN 0 WHEN 'comida' THEN 1 ELSE 2 END",
            [household_id, start, end])]


def save_plan_rows(household_id, rows):
    cols = db.TABLES["meal_plan"][0]
    with db.connect() as conn:
        for row in rows:
            row = {**row, "household_id": household_id}
            conn.execute(f"INSERT OR REPLACE INTO meal_plan ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                         [row.get(c) for c in cols])


def delete_plan_slot(household_id, date, meal):
    with db.connect() as conn:
        return conn.execute("DELETE FROM meal_plan WHERE household_id = ? AND date = ? AND meal = ?",
                            [household_id, date, meal]).rowcount
