"""Move the Hevy history from the flat `workouts` table into sessions + sets.

The old table holds most workouts twice: once from the Hevy CSV export (English exercise
names, local time) and once from the Hevy API (Spanish names, UTC). This script:
  1. maps every exercise name to the Spanish catalog (src/training/catalog.py),
  2. converts API times from UTC to Europe/Madrid,
  3. drops the second copy of each workout (same title, same minute, same sets),
  4. stores the result as sessions + sets and rebuilds `workouts` and the derived tables.

    python -m scripts.migrate_hevy_history            # dry run: report only, changes nothing
    python -m scripts.migrate_hevy_history --apply    # backup the database, then migrate

Safe to run again: session ids are deterministic, so a second run rewrites the same rows.
"""

import argparse
import sqlite3
import sys
import uuid
from datetime import datetime, timezone

from src.config import DB_PATH
from src.storage import db
from src.storage import training as repo
from src.training import service
from src.training.catalog import HEVY_NAMES_EN, HEVY_NAMES_ES, hevy_name_to_id

LEGACY_FMT = "%d %b %Y, %H:%M"


def _local_minute(date_str, from_api):
    dt = datetime.strptime(date_str, LEGACY_FMT)
    if from_api:
        dt = dt.replace(tzinfo=timezone.utc).astimezone(service.LOCAL_TZ).replace(tzinfo=None)
    return dt


def plan_migration(rows):
    """rows: legacy workout rows (dicts with rowid) for ONE user, in insertion order.

    Returns (sessions, report). Each session: {title, started_at, source_kind, sets: [...]}.
    Pure function: no database access, so it can be tested.
    """
    groups = {}
    for r in rows:
        groups.setdefault((r["workout"], r["date"]), []).append(r)

    unknown = set()
    built = []
    for (title, date_str), group in groups.items():
        # The CSV export was all English; the API used Spanish names, falling back to
        # English for exercises Hevy had not translated. So any Spanish name → API (UTC).
        names = {r["exercise"].strip() for r in group}
        from_api = bool(names & HEVY_NAMES_ES.keys()) or not (names & HEVY_NAMES_EN.keys())
        started = _local_minute(date_str, from_api)
        order = []  # exercises in order of first appearance
        sets = []
        for r in sorted(group, key=lambda x: (x["rowid"])):
            ex_id = hevy_name_to_id(r["exercise"])
            if ex_id is None:
                unknown.add(r["exercise"])
                ex_id = "unknown:" + r["exercise"].strip()
            if ex_id not in order:
                order.append(ex_id)
            sets.append({"exercise_id": ex_id, "set_index": int(r["set_index"] or 0),
                         "reps": r["reps"], "weight": r["weight"]})
        sets.sort(key=lambda s: (order.index(s["exercise_id"]), s["set_index"]))
        built.append({"title": title, "started_at": started, "from_api": from_api,
                      "order": order, "sets": sets})

    def signature(session):
        return sorted((s["exercise_id"], s["set_index"], s["reps"], s["weight"]) for s in session["sets"])

    # CSV copies first, so they win when a workout exists twice
    built.sort(key=lambda s: (s["from_api"], s["started_at"]))
    kept = {}
    duplicates = conflicts = 0
    for session in built:
        key = (session["title"], session["started_at"])
        if key not in kept:
            kept[key] = session
        elif signature(kept[key]) == signature(session):
            duplicates += 1
        else:
            conflicts += 1  # same title and minute but different sets: keep the bigger one
            if len(session["sets"]) > len(kept[key]["sets"]):
                kept[key] = session

    sessions = sorted(kept.values(), key=lambda s: s["started_at"])
    report = {
        "legacy_rows": len(rows),
        "legacy_sessions": len(groups),
        "csv_sessions": sum(1 for s in built if not s["from_api"]),
        "api_sessions": sum(1 for s in built if s["from_api"]),
        "duplicates_removed": duplicates,
        "conflicts": conflicts,
        "sessions_after": len(sessions),
        "sets_after": sum(len(s["sets"]) for s in sessions),
        "unknown_names": sorted(unknown),
        "first": sessions[0]["started_at"].isoformat() if sessions else None,
        "last": sessions[-1]["started_at"].isoformat() if sessions else None,
    }
    return sessions, report


def _session_id(user_id, session):
    seed = f"{user_id}|{session['title']}|{session['started_at'].isoformat()}"
    return "hevy_" + uuid.uuid5(uuid.NAMESPACE_URL, seed).hex[:16]


def _backup():
    target = DB_PATH.with_name(f"{DB_PATH.stem}.antes-migracion-{datetime.now():%Y%m%d-%H%M%S}.db")
    src = sqlite3.connect(DB_PATH)
    dst = sqlite3.connect(target)
    with dst:
        src.backup(dst)
    src.close()
    dst.close()
    return target


def _apply(user_id, sessions):
    known = service.exercises(user_id)
    for session in sessions:
        for ex_id in session["order"]:
            if ex_id.startswith("unknown:") and ex_id not in known:
                created = service.create_exercise(user_id, ex_id[len("unknown:"):], "cuerpo completo",
                                                  "otro", "weight_reps")
                known[ex_id] = created
        sets = [{"ex_position": session["order"].index(s["exercise_id"]),
                 "set_index": s["set_index"],
                 "exercise_id": known[s["exercise_id"]]["id"] if s["exercise_id"].startswith("unknown:")
                 else s["exercise_id"],
                 "set_type": "normal", "weight": s["weight"], "reps": s["reps"],
                 "duration_s": None, "distance_km": None} for s in session["sets"]]
        repo.save_session(user_id, {
            "session_id": _session_id(user_id, session), "title": session["title"],
            "routine_id": None, "started_at": session["started_at"].isoformat(),
            "ended_at": None, "notes": None, "source": "hevy",
        }, sets)
    return service.rebuild_workout_tables(user_id)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="backup the database and migrate")
    args = parser.parse_args(argv)

    # Read-only connection: the dry run must not touch the database at all
    conn = sqlite3.connect(f"file:{DB_PATH.as_posix()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    rows = [dict(r) for r in conn.execute("SELECT rowid, * FROM workouts ORDER BY rowid")]
    conn.close()
    users = sorted({r["user_id"] for r in rows})
    if not users:
        print("No hay entrenos en la tabla antigua: nada que migrar.")
        return 0

    plans = {}
    for user_id in users:
        sessions, report = plan_migration([r for r in rows if r["user_id"] == user_id])
        plans[user_id] = sessions
        print(f"\n== {user_id}")
        for key, value in report.items():
            print(f"  {key}: {value}")

    if not args.apply:
        print("\nSimulación: no se ha cambiado nada. Para aplicar: --apply")
        return 0

    backup = _backup()
    print(f"\nCopia de seguridad: {backup}")
    db.init_db()  # creates the new training tables
    for user_id, sessions in plans.items():
        flat = _apply(user_id, sessions)
        print(f"{user_id}: {len(sessions)} entrenamientos migrados, tabla workouts regenerada ({flat} series).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
