"""Debug endpoints — diagnostics and data repair for the current user."""
import os
import logging
from fastapi import APIRouter, Depends
from src.api_server.deps import get_current_user
from src.storage import db
from src.storage.repositories import get_user_rows

router = APIRouter(prefix="/debug", tags=["debug"])
logger = logging.getLogger(__name__)

TABLES = {
    "daily_activity":   ["steps", "calories", "distance_km", "active_minutes"],
    "heart_rate_daily": ["hr_avg", "hr_max", "hr_min", "resting_hr"],
    "sleep":            ["duration_hours", "deep_min", "rem_min"],
    "daily_health":     ["hrv_ms", "spo2_avg", "respiratory_rate"],
    "body_weight":      ["weight", "source"],
    "workouts":         ["exercise", "weight", "volume"],
}

# Sanity bounds for detecting corrupt data in sheets
_BOUNDS = {
    "daily_activity":   {"calories": (0, 8_000)},
    "heart_rate_daily": {"hr_avg": (20, 250), "hr_max": (20, 300), "hr_min": (10, 250)},
    "sleep":            {"duration_hours": (0, 20)},
}


def _is_corrupt(table: str, row: dict) -> list[str]:
    """Return list of field names that are outside sane bounds."""
    issues = []
    bounds = _BOUNDS.get(table, {})
    for field, (lo, hi) in bounds.items():
        val = row.get(field)
        if val is None or val == "":
            continue
        try:
            v = float(val)
            if v < lo or v > hi:
                issues.append(f"{field}={v} (expected {lo}–{hi})")
        except (ValueError, TypeError):
            pass
    return issues


@router.get("/counts")
def data_counts(username: str = Depends(get_current_user)):
    """Row counts + last entry + corruption check."""
    result = {}

    for table, sample_fields in TABLES.items():
        try:
            user_rows = get_user_rows(table, username)

            last = None
            corrupt_count = 0
            corrupt_examples = []

            if user_rows:
                date_key = "week" if "week" in (user_rows[0] or {}) else "date"
                sorted_rows = sorted(user_rows, key=lambda r: str(r.get(date_key, "")), reverse=True)
                last_row = sorted_rows[0]
                last = {k: last_row.get(k) for k in ["date", "week"] + sample_fields if k in last_row}

                for row in user_rows:
                    issues = _is_corrupt(table, row)
                    if issues:
                        corrupt_count += 1
                        if len(corrupt_examples) < 3:
                            corrupt_examples.append({"date": row.get("date"), "issues": issues})

            result[table] = {
                "count": len(user_rows),
                "last": last,
                "corrupt_rows": corrupt_count,
                "corrupt_examples": corrupt_examples,
            }
        except Exception as e:
            result[table] = {"count": -1, "error": str(e)}
    return {"username": username, "tables": result}


@router.get("/sample/{table}")
def sample_rows(table: str, n: int = 5, username: str = Depends(get_current_user)):
    """Return the N most recent rows from a table for the current user."""
    if table not in TABLES:
        return {"error": f"unknown table '{table}'. Valid: {list(TABLES.keys())}"}
    try:
        user_rows = get_user_rows(table, username)
        date_key = "week" if user_rows and "week" in user_rows[0] else "date"
        sorted_rows = sorted(user_rows, key=lambda r: str(r.get(date_key, "")), reverse=True)
        return {"table": table, "rows": sorted_rows[:n]}
    except Exception as e:
        return {"error": str(e)}


@router.delete("/purge/{table}")
def purge_corrupt_rows(table: str, username: str = Depends(get_current_user)):
    """Delete rows with out-of-bounds values for the current user from a table."""
    if table not in _BOUNDS:
        return {"error": f"no bounds defined for '{table}' — cannot auto-purge"}
    try:
        deleted = 0
        for row in get_user_rows(table, username):
            issues = _is_corrupt(table, row)
            if issues:
                deleted += db.delete_rows(table, username, "date = ?", [row["date"]])
                logger.info("[purge] deleted %s row date=%s: %s", table, row["date"], issues)

        return {"table": table, "deleted": deleted, "message": f"Eliminadas {deleted} filas con datos corruptos"}
    except Exception as e:
        logger.error("[purge] error: %s", e)
        return {"error": str(e)}


from src.config import GOOGLE_TOKEN_FILE, LOG_DIR

_LOG_FILE = LOG_DIR / "app.log"


@router.get("/logs")
def get_log_entries(n: int = 200, username: str = Depends(get_current_user)):
    """Return the last N lines from the rotating log file."""
    path = str(_LOG_FILE)
    if not os.path.exists(path):
        return {"logs": [], "note": f"Log file not found at {path}"}
    with open(path, encoding="utf-8", errors="replace") as f:
        lines = f.readlines()
    recent = [l.rstrip() for l in lines[-n:] if l.strip()]
    return {"logs": recent}


@router.delete("/pr")
def delete_pr(exercise: str, username: str = Depends(get_current_user)):
    """Delete all PR rows for a given exercise for the current user."""
    try:
        deleted = db.delete_rows("prs", username, "LOWER(exercise) LIKE ?", [f"%{exercise.lower()}%"])
        logger.info("[debug] deleted %d PR row(s) matching '%s'", deleted, exercise)
        return {"deleted": deleted, "message": f"Eliminados {deleted} PR(s) de '{exercise}'"}
    except Exception as e:
        logger.error("[debug] delete_pr error: %s", e)
        return {"error": str(e)}


@router.get("/token-status")
def token_status(username: str = Depends(get_current_user)):
    """Check whether the Google Fit token file exists and if it looks valid."""
    token_file = str(GOOGLE_TOKEN_FILE)
    exists = os.path.exists(token_file)
    info: dict = {"file_exists": exists}
    if exists:
        try:
            import json
            with open(token_file) as f:
                data = json.load(f)
            info["has_token"] = bool(data.get("token"))
            info["has_refresh"] = bool(data.get("refresh_token"))
            info["expiry"] = data.get("expiry", "unknown")
            info["scopes"] = data.get("scopes", [])
        except Exception as e:
            info["parse_error"] = str(e)
    return info
