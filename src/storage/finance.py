"""SQLite access for Monster Finanzas. Every query is scoped to one household."""

from src.storage import db

_KEYS = {
    "fin_accounts": "account_id", "fin_categories": "category_id", "fin_movements": "movement_id",
    "fin_subscriptions": "sub_id", "fin_goals": "goal_id",
}


# ── Household ─────────────────────────────────────────────────────────────────

def household_of(username):
    """A user's household id; a user who was never linked is a household of one."""
    with db.connect() as conn:
        row = conn.execute("SELECT household_id FROM fin_members WHERE username = ?", [username]).fetchone()
    return row["household_id"] if row else username


def members(household_id):
    with db.connect() as conn:
        rows = [r["username"] for r in conn.execute(
            "SELECT username FROM fin_members WHERE household_id = ? ORDER BY username", [household_id])]
    return rows or [household_id]


def link(username, household_id):
    with db.connect() as conn:
        conn.execute("INSERT INTO fin_members (username, household_id) VALUES (?, ?) "
                     "ON CONFLICT (username) DO UPDATE SET household_id = excluded.household_id",
                     [username, household_id])


# ── Generic rows ──────────────────────────────────────────────────────────────

def list_rows(table, household_id, order_by):
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            f"SELECT * FROM {table} WHERE household_id = ? ORDER BY {order_by}", [household_id])]


def get_row(table, household_id, row_id):
    with db.connect() as conn:
        row = conn.execute(f"SELECT * FROM {table} WHERE household_id = ? AND {_KEYS[table]} = ?",
                           [household_id, row_id]).fetchone()
    return dict(row) if row else None


def save_rows(table, household_id, rows):
    """Insert or replace rows (each keyed by its id column)."""
    columns = db.TABLES[table][0]
    with db.connect() as conn:
        for row in rows:
            row = {**row, "household_id": household_id}
            cols = [c for c in columns if c in row]
            conn.execute(
                f"INSERT OR REPLACE INTO {table} ({', '.join(cols)}) VALUES ({', '.join('?' for _ in cols)})",
                [row[c] for c in cols])


def delete_row(table, household_id, row_id):
    with db.connect() as conn:
        return conn.execute(f"DELETE FROM {table} WHERE household_id = ? AND {_KEYS[table]} = ?",
                            [household_id, row_id]).rowcount


def count_where(table, household_id, column, value):
    with db.connect() as conn:
        return conn.execute(f"SELECT COUNT(*) FROM {table} WHERE household_id = ? AND {column} = ?",
                            [household_id, value]).fetchone()[0]


# ── Movements ─────────────────────────────────────────────────────────────────

def movements(household_id, start=None, end=None, account_id=None, category_id=None, limit=500, offset=0):
    sql, params = "SELECT * FROM fin_movements WHERE household_id = ?", [household_id]
    for clause, value in (("date >= ?", start), ("date <= ?", end),
                          ("account_id = ?", account_id), ("category_id = ?", category_id)):
        if value:
            sql += f" AND {clause}"
            params.append(value)
    sql += " ORDER BY date DESC, created_at DESC LIMIT ? OFFSET ?"
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(sql, [*params, limit, offset])]


def balances(household_id):
    """Account id → sum of its movements."""
    with db.connect() as conn:
        return {r["account_id"]: r["total"] or 0 for r in conn.execute(
            "SELECT account_id, SUM(amount) AS total FROM fin_movements WHERE household_id = ? GROUP BY account_id",
            [household_id])}


def import_hashes(household_id, account_id):
    with db.connect() as conn:
        return {r[0] for r in conn.execute(
            "SELECT import_hash FROM fin_movements WHERE household_id = ? AND account_id = ? AND import_hash IS NOT NULL",
            [household_id, account_id])}


def category_by_concept(household_id):
    """Concept (lowercase) → category of its latest movement: learns from past choices."""
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT lower(concept) AS c, category_id FROM fin_movements WHERE household_id = ? "
            "AND category_id IS NOT NULL ORDER BY date, created_at", [household_id])
        return {r["c"]: r["category_id"] for r in rows}
