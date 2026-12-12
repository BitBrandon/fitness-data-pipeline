"""SQLite storage — single-file database, replaces Google Sheets as the main store.

The file lives OUTSIDE OneDrive (syncing a live SQLite file can corrupt it).
Path comes from MONSTERFIT_DB_PATH in .env.
"""

import sqlite3
from contextlib import contextmanager

from src.config import DB_PATH

# Table → (columns in order, primary/unique key columns).
# Every user-specific table carries user_id.
TABLES = {
    "users": (
        # csv_path and hevy_api_key are left over from the Hevy era: unused, kept so old databases match
        ["username", "password_hash", "csv_path", "hevy_api_key", "tokens_valid_after", "role"],
        ["username"],
    ),
    # Failed logins per "user|address": 5 failures lock it for a while, longer each time
    "login_throttle": (
        ["key", "fails", "strikes", "locked_until", "last_fail"],
        ["key"],
    ),
    "daily_activity": (
        ["user_id", "date", "steps", "calories", "active_calories", "active_minutes",
         "distance_km", "azm_total", "azm_fat_burn", "azm_cardio", "azm_peak"],
        ["user_id", "date"],
    ),
    "heart_rate_daily": (
        ["user_id", "date", "hr_avg", "hr_max", "hr_min", "resting_hr"],
        ["user_id", "date"],
    ),
    "sleep": (
        ["user_id", "date", "duration_hours", "deep_min", "light_min", "rem_min", "awake_min"],
        ["user_id", "date"],
    ),
    "daily_health": (
        ["user_id", "date", "hrv_ms", "spo2_avg", "spo2_min", "spo2_max", "respiratory_rate"],
        ["user_id", "date"],
    ),
    "body_weight": (
        ["user_id", "date", "weight", "source"],
        ["user_id", "date"],
    ),
    "workouts": (
        ["user_id", "workout", "date", "exercise", "set_index", "reps", "weight", "volume"],
        ["user_id", "workout", "date", "exercise", "set_index", "reps", "weight"],
    ),
    "exercise_summary": (
        ["user_id", "exercise", "total_sets", "max_weight", "total_volume"],
        ["user_id", "exercise"],
    ),
    "prs": (
        ["user_id", "exercise", "pr_weight", "date"],
        ["user_id", "exercise"],
    ),
    "weekly_volume": (
        ["user_id", "week", "total_volume", "total_sets"],
        ["user_id", "week"],
    ),
    "daily_summary": (
        ["user_id", "date", "summary_text"],
        ["user_id", "date"],
    ),
    # ── Training log (source of truth for workouts; `workouts` above is rebuilt from it) ──
    "exercises_custom": (
        ["user_id", "exercise_id", "name", "muscle", "equipment", "kind"],
        ["user_id", "exercise_id"],
    ),
    "routines": (
        ["user_id", "routine_id", "name", "notes", "position", "updated_at"],
        ["user_id", "routine_id"],
    ),
    "routine_sets": (
        ["user_id", "routine_id", "ex_position", "set_index", "exercise_id",
         "reps", "weight", "duration_s", "distance_km", "rest_s"],
        ["user_id", "routine_id", "ex_position", "set_index"],
    ),
    "workout_sessions": (
        ["user_id", "session_id", "title", "routine_id", "started_at", "ended_at", "notes", "source"],
        ["user_id", "session_id"],
    ),
    "workout_sets": (
        ["user_id", "session_id", "ex_position", "set_index", "exercise_id", "set_type",
         "weight", "reps", "duration_s", "distance_km"],
        ["user_id", "session_id", "ex_position", "set_index"],
    ),
    # ── Meals ──
    "food_log": (
        ["user_id", "entry_id", "date", "meal", "name", "grams", "kcal", "protein_g", "carbs_g",
         "fat_g", "source", "code", "logged_at"],
        ["user_id", "entry_id"],
    ),
    # Saved dishes ("mi arroz con huevo y soja"): one portion with its calories and macros
    "my_foods": (
        ["user_id", "food_id", "name", "grams", "kcal", "protein_g", "carbs_g", "fat_g", "code", "uses", "last_used"],
        ["user_id", "food_id"],
    ),
    # ── Finanzas: everything belongs to a household shared by its members ──
    "fin_members": (
        ["username", "household_id"],
        ["username"],
    ),
    "fin_accounts": (
        ["household_id", "account_id", "name", "kind", "owner", "initial_balance", "position", "archived"],
        ["household_id", "account_id"],
    ),
    "fin_categories": (
        ["household_id", "category_id", "name", "kind", "icon", "budget_monthly", "position"],
        ["household_id", "category_id"],
    ),
    "fin_movements": (
        ["household_id", "movement_id", "account_id", "date", "amount", "concept", "category_id",
         "paid_by", "note", "source", "import_hash", "created_at"],
        ["household_id", "movement_id"],
    ),
    "fin_subscriptions": (
        ["household_id", "sub_id", "name", "amount", "period", "next_date", "account_id", "category_id", "active"],
        ["household_id", "sub_id"],
    ),
    "fin_goals": (
        ["household_id", "goal_id", "name", "target", "saved", "deadline", "position"],
        ["household_id", "goal_id"],
    ),
    # ── Lista de la compra + despensa (inventory), per household like Finanzas ──
    "pantry_items": (
        ["household_id", "item_id", "name", "category", "unit", "quantity", "min_quantity", "on_list",
         "to_buy", "checked", "grams_per_unit", "kcal_per_unit", "protein_per_unit", "carbs_per_unit",
         "fat_per_unit", "code", "last_bought", "updated_at", "price", "expires"],
        ["household_id", "item_id"],
    ),
    # Exercise the watch does not see (punching bag, push-ups at home...): described in words, calories estimated
    "extra_activity": (
        ["user_id", "entry_id", "date", "title", "minutes", "kcal", "detail", "created_at"],
        ["user_id", "entry_id"],
    ),
    # Small per-user settings stored on the server (the coach needs them): "injury" -> text
    "user_prefs": (
        ["user_id", "key", "value"],
        ["user_id", "key"],
    ),
    # Notes to myself about the app ("esto no me gusta", "falta esto"); the developer reads them next session
    "feedback_notes": (
        ["user_id", "note_id", "created_at", "kind", "text", "done"],
        ["user_id", "note_id"],
    ),
    # Weekly menu: one dish per day and meal; ingredients is JSON [{name, quantity, unit, category}]
    "meal_plan": (
        ["household_id", "date", "meal", "dish", "ingredients", "kcal", "protein_g", "updated_at"],
        ["household_id", "date", "meal"],
    ),
    # Lists made once and used again ("la compra de siempre"); items is JSON [{item_id, to_buy}]
    "shopping_templates": (
        ["household_id", "template_id", "name", "items", "updated_at"],
        ["household_id", "template_id"],
    ),
}

_TEXT_COLUMNS = {"key", "value", "title", "detail", "role", "note_id", "kind", "text", "created_at", "expires", "username", "password_hash", "csv_path", "hevy_api_key", "user_id", "date",
                 "workout", "exercise", "week", "summary_text", "source",
                 "exercise_id", "name", "muscle", "equipment", "kind", "routine_id", "notes",
                 "updated_at", "session_id", "title", "started_at", "ended_at", "set_type",
                 "entry_id", "meal", "code", "logged_at",
                 "household_id", "account_id", "owner", "category_id", "icon", "movement_id", "template_id", "items", "dish", "ingredients",
                 "concept", "paid_by", "note", "import_hash", "created_at", "sub_id", "period",
                 "next_date", "goal_id", "deadline", "item_id", "category", "unit", "last_bought", "food_id", "last_used"}


def _create_sql(table, columns, key):
    cols = ", ".join(f"{c} {'TEXT' if c in _TEXT_COLUMNS else 'REAL'}" for c in columns)
    return f"CREATE TABLE IF NOT EXISTS {table} ({cols}, PRIMARY KEY ({', '.join(key)}))"


@contextmanager
def connect():
    """Short-lived connection per operation; commits on success."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with connect() as conn:
        for table, (columns, key) in TABLES.items():
            conn.execute(_create_sql(table, columns, key))
            # Add columns introduced after the table was first created
            existing = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
            for column in columns:
                if column not in existing:
                    kind = "TEXT" if column in _TEXT_COLUMNS else "REAL"
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")


def write_rows(table, rows, mode="upsert"):
    """Write dict rows. mode='upsert' updates existing keys, 'ignore' keeps existing rows.

    Columns missing from a row are left untouched on update (so partial writes,
    e.g. only resting_hr, don't wipe other metrics). Returns number of rows written.
    """
    if not rows:
        return 0
    columns, key = TABLES[table]
    written = 0
    with connect() as conn:
        for row in rows:
            cols = [c for c in columns if c in row]
            placeholders = ", ".join("?" for _ in cols)
            sql = f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({placeholders})"
            update_cols = [c for c in cols if c not in key]
            if mode == "upsert" and update_cols:
                sets = ", ".join(f"{c} = excluded.{c}" for c in update_cols)
                sql += f" ON CONFLICT ({', '.join(key)}) DO UPDATE SET {sets}"
            else:
                sql += f" ON CONFLICT ({', '.join(key)}) DO NOTHING"
            written += conn.execute(sql, [row[c] for c in cols]).rowcount
    return written


def read_rows(table, user_id=None, order_by="date"):
    """All rows of a table (optionally for one user) as plain dicts."""
    columns, _ = TABLES[table]
    sql = f"SELECT * FROM {table}"
    params = []
    if user_id is not None:
        sql += " WHERE user_id = ?"
        params.append(str(user_id))
    if order_by in columns:
        sql += f" ORDER BY {order_by}"
    with connect() as conn:
        return [dict(r) for r in conn.execute(sql, params)]


def existing_values(table, user_id, column):
    """Set of values already stored in one column for a user (for 'new vs updated' counts)."""
    with connect() as conn:
        return {r[0] for r in conn.execute(f"SELECT {column} FROM {table} WHERE user_id = ?", [str(user_id)])}


def delete_rows(table, user_id, where_sql, params=()):
    with connect() as conn:
        return conn.execute(
            f"DELETE FROM {table} WHERE user_id = ? AND ({where_sql})", [str(user_id), *params]
        ).rowcount
