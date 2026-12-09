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
