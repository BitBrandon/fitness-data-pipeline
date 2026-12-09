"""SQLite access for the training log: custom exercises, routines, sessions and sets.

Multi-row writes (a routine with its sets, a session with its sets) happen in one
transaction so a half-saved workout can never be left behind.
"""

from src.storage import db

_SESSION_COLS = db.TABLES["workout_sessions"][0]
_SET_COLS = db.TABLES["workout_sets"][0]
_ROUTINE_COLS = db.TABLES["routines"][0]
_ROUTINE_SET_COLS = db.TABLES["routine_sets"][0]


def _insert(conn, table, row):
    columns = [c for c in db.TABLES[table][0] if c in row]
    conn.execute(
        f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join('?' for _ in columns)})",
        [row[c] for c in columns],
    )


def _int(value):
    return int(value) if value is not None else None


# ── Custom exercises ──────────────────────────────────────────────────────────

def custom_exercises(user_id):
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT exercise_id, name, muscle, equipment, kind FROM exercises_custom "
            "WHERE user_id = ? ORDER BY name", [user_id]).fetchall()
    return [{"id": r["exercise_id"], "name": r["name"], "muscle": r["muscle"],
             "equipment": r["equipment"], "kind": r["kind"], "custom": True} for r in rows]


def add_custom_exercise(user_id, exercise):
    with db.connect() as conn:
        _insert(conn, "exercises_custom", {
            "user_id": user_id, "exercise_id": exercise["id"], "name": exercise["name"],
            "muscle": exercise["muscle"], "equipment": exercise["equipment"], "kind": exercise["kind"],
        })


# ── Routines ──────────────────────────────────────────────────────────────────

def save_routine(user_id, routine, set_rows):
    """Insert or replace a routine and all its planned sets."""
    with db.connect() as conn:
        conn.execute("DELETE FROM routine_sets WHERE user_id = ? AND routine_id = ?",
                     [user_id, routine["routine_id"]])
        conn.execute("DELETE FROM routines WHERE user_id = ? AND routine_id = ?",
                     [user_id, routine["routine_id"]])
        _insert(conn, "routines", {**routine, "user_id": user_id})
        for row in set_rows:
            _insert(conn, "routine_sets", {**row, "user_id": user_id,
                                           "routine_id": routine["routine_id"]})


def delete_routine(user_id, routine_id):
    with db.connect() as conn:
        conn.execute("DELETE FROM routine_sets WHERE user_id = ? AND routine_id = ?", [user_id, routine_id])
        return conn.execute("DELETE FROM routines WHERE user_id = ? AND routine_id = ?",
                            [user_id, routine_id]).rowcount


def list_routines(user_id):
    """Routines with their planned sets, in display order."""
    with db.connect() as conn:
        routines = [dict(r) for r in conn.execute(
            "SELECT * FROM routines WHERE user_id = ? ORDER BY position, name", [user_id])]
        sets = [dict(r) for r in conn.execute(
            "SELECT * FROM routine_sets WHERE user_id = ? ORDER BY routine_id, ex_position, set_index",
            [user_id])]
    by_routine = {}
    for s in sets:
        by_routine.setdefault(s["routine_id"], []).append(s)
    for r in routines:
        r["position"] = _int(r["position"])
        r["sets"] = by_routine.get(r["routine_id"], [])
    return routines


# ── Sessions ──────────────────────────────────────────────────────────────────

def save_session(user_id, session, set_rows):
    """Insert or replace a session and all its sets (idempotent: same id → same result)."""
    with db.connect() as conn:
        conn.execute("DELETE FROM workout_sets WHERE user_id = ? AND session_id = ?",
                     [user_id, session["session_id"]])
        conn.execute("DELETE FROM workout_sessions WHERE user_id = ? AND session_id = ?",
                     [user_id, session["session_id"]])
        _insert(conn, "workout_sessions", {**session, "user_id": user_id})
        for row in set_rows:
            _insert(conn, "workout_sets", {**row, "user_id": user_id,
                                           "session_id": session["session_id"]})


def delete_session(user_id, session_id):
    with db.connect() as conn:
        conn.execute("DELETE FROM workout_sets WHERE user_id = ? AND session_id = ?", [user_id, session_id])
        return conn.execute("DELETE FROM workout_sessions WHERE user_id = ? AND session_id = ?",
                            [user_id, session_id]).rowcount


def list_sessions(user_id, limit=20, offset=0):
    """Most recent sessions first, without their sets."""
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM workout_sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT ? OFFSET ?",
            [user_id, limit, offset])]


def get_session(user_id, session_id):
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM workout_sessions WHERE user_id = ? AND session_id = ?",
                           [user_id, session_id]).fetchone()
        if row is None:
            return None
        sets = [dict(r) for r in conn.execute(
            "SELECT * FROM workout_sets WHERE user_id = ? AND session_id = ? ORDER BY ex_position, set_index",
            [user_id, session_id])]
    return {**dict(row), "sets": sets}


def all_sets_with_sessions(user_id):
    """Every set joined with its session (for rebuilding the flat `workouts` table)."""
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT s.title, s.started_at, w.* FROM workout_sets w "
            "JOIN workout_sessions s ON s.user_id = w.user_id AND s.session_id = w.session_id "
            "WHERE w.user_id = ? ORDER BY s.started_at, w.ex_position, w.set_index", [user_id])]


def last_sets(user_id, exercise_ids):
    """For each exercise: its sets in the most recent session that included it."""
    result = {}
    with db.connect() as conn:
        for exercise_id in exercise_ids:
            row = conn.execute(
                "SELECT s.session_id, s.started_at FROM workout_sessions s "
                "JOIN workout_sets w ON w.user_id = s.user_id AND w.session_id = s.session_id "
                "WHERE s.user_id = ? AND w.exercise_id = ? ORDER BY s.started_at DESC LIMIT 1",
                [user_id, exercise_id]).fetchone()
            if row is None:
                continue
            sets = conn.execute(
                "SELECT set_type, weight, reps, duration_s, distance_km FROM workout_sets "
                "WHERE user_id = ? AND session_id = ? AND exercise_id = ? ORDER BY ex_position, set_index",
                [user_id, row["session_id"], exercise_id]).fetchall()
            result[exercise_id] = {"started_at": row["started_at"], "sets": [dict(s) for s in sets]}
    return result


def replace_user_rows(table, user_id, rows):
    """Delete all of a user's rows in a derived table and write the new ones."""
    with db.connect() as conn:
        conn.execute(f"DELETE FROM {table} WHERE user_id = ?", [user_id])
        for row in rows:
            _insert(conn, table, {**row, "user_id": user_id})
