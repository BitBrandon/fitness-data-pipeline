"""SQLite access for the meal log (table food_log)."""

from src.storage import db


def save_entry(user_id, row):
    """Insert or replace one food entry (the app generates entry_id, so retries are safe)."""
    with db.connect() as conn:
        conn.execute("DELETE FROM food_log WHERE user_id = ? AND entry_id = ?", [user_id, row["entry_id"]])
        columns = [c for c in db.TABLES["food_log"][0] if c in row or c == "user_id"]
        values = [user_id if c == "user_id" else row[c] for c in columns]
        conn.execute(f"INSERT INTO food_log ({', '.join(columns)}) VALUES ({', '.join('?' for _ in columns)})", values)


def delete_entry(user_id, entry_id):
    with db.connect() as conn:
        return conn.execute("DELETE FROM food_log WHERE user_id = ? AND entry_id = ?", [user_id, entry_id]).rowcount


def entries_for_day(user_id, date):
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM food_log WHERE user_id = ? AND date = ? ORDER BY logged_at", [user_id, date])]


def daily_totals(user_id, since):
    """kcal and macros per day from `since` (YYYY-MM-DD) on."""
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT date, ROUND(SUM(kcal)) AS kcal, ROUND(SUM(COALESCE(protein_g, 0)), 1) AS protein_g, "
            "ROUND(SUM(COALESCE(carbs_g, 0)), 1) AS carbs_g, ROUND(SUM(COALESCE(fat_g, 0)), 1) AS fat_g, "
            "COUNT(*) AS entries FROM food_log WHERE user_id = ? AND date >= ? GROUP BY date ORDER BY date",
            [user_id, since])]


def entries_since(user_id, since):
    """Entries from `since` (YYYY-MM-DD) on, newest first."""
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM food_log WHERE user_id = ? AND date >= ? ORDER BY date DESC, logged_at DESC", [user_id, since])]


def get_entry(user_id, entry_id):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM food_log WHERE user_id = ? AND entry_id = ?", [user_id, entry_id]).fetchone()
    return dict(row) if row else None


# ── Saved dishes ──────────────────────────────────────────────────────────────

def my_foods(user_id):
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM my_foods WHERE user_id = ? ORDER BY uses DESC, name COLLATE NOCASE", [user_id])]


def get_my_food(user_id, food_id):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM my_foods WHERE user_id = ? AND food_id = ?", [user_id, food_id]).fetchone()
    return dict(row) if row else None


def save_my_food(user_id, row):
    columns = [c for c in db.TABLES["my_foods"][0] if c in row or c == "user_id"]
    values = [user_id if c == "user_id" else row[c] for c in columns]
    with db.connect() as conn:
        conn.execute(f"INSERT OR REPLACE INTO my_foods ({', '.join(columns)}) VALUES ({', '.join('?' for _ in columns)})", values)


def delete_my_food(user_id, food_id):
    with db.connect() as conn:
        return conn.execute("DELETE FROM my_foods WHERE user_id = ? AND food_id = ?", [user_id, food_id]).rowcount
