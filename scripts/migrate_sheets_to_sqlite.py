"""One-off migration: copy every Google Sheets table into the SQLite database.

Read-only on the Sheets side — the spreadsheet stays as a backup.
Safe to re-run: existing SQLite rows are updated, nothing is duplicated.

    python -m scripts.migrate_sheets_to_sqlite

Data notes (verified 2026-11-04):
- Rows with an empty user_id predate multi-user support; with a single user they belong to them.
- workouts rows without set_index come from the old CSV import. Every one of those sessions
  is also present in the Hevy API rows (1h apart: CSV local time vs API UTC), so they are
  skipped — the sheet was counting them twice.
- Exact duplicate rows collapse onto the same primary key.
"""

from datetime import date, timedelta

import gspread

from src.storage import db
from src.storage.repositories import SPREADSHEET_NAME
from src.storage.sheets_client import get_all_records_retried, get_gspread_client
from src.storage.user_auth import hash_password


def _sleep_row(row):
    # Legacy rows stored duration_hours in minutes
    hours = float(row.get("duration_hours") or 0)
    if hours > 24:
        row["duration_hours"] = round(hours / 60, 2)
    return row


def _weight_row(row):
    row["source"] = row.get("source") or "manual"
    return row


def _workout_row(row):
    # Old CSV-import rows (no set_index) duplicate Hevy API rows — skip them
    return row if row.get("set_index") is not None else None


_FIXUPS = {"sleep": _sleep_row, "body_weight": _weight_row, "workouts": _workout_row}


def _sheet_date(value):
    """Sheets serial day numbers (e.g. 46125) → 'YYYY-MM-DD'."""
    if isinstance(value, (int, float)):
        return (date(1899, 12, 30) + timedelta(days=int(value))).isoformat()
    return str(value)


def _to_row(record, columns, default_user):
    row = {}
    for column in columns:
        value = record.get(column)
        if value == "":
            value = None
        if column == "user_id":
            value = str(value) if value is not None else default_user
        elif column == "date" and value is not None:
            value = _sheet_date(value)
        elif column == "week" and value is not None:
            value = str(value)
        row[column] = value
    return row


def migrate_users(spreadsheet):
    records = spreadsheet.worksheet("users").get_all_records(numericise_ignore=["all"])
    rows = []
    for r in records:
        username = str(r.get("username", "")).strip().lower()
        if not username:
            continue
        rows.append({
            "username": username,
            "password_hash": hash_password(r.get("password", "")),
            "csv_path": str(r.get("csv_path") or ""),
            "hevy_api_key": str(r.get("hevy_api_key") or ""),
        })
    db.write_rows("users", rows)
    return len(rows)


def migrate_table(spreadsheet, table, default_user):
    try:
        sheet = spreadsheet.worksheet(table)
    except gspread.WorksheetNotFound:
        return 0, 0
    columns, key = db.TABLES[table]
    fix = _FIXUPS.get(table, lambda r: r)
    records = get_all_records_retried(sheet)
    rows = []
    for record in records:
        row = fix(_to_row(record, columns, default_user))
        if row and all(row.get(k) not in (None, "") for k in key):
            rows.append(row)
    db.write_rows(table, rows)
    return len(records), len(rows)


def main():
    db.init_db()
    spreadsheet = get_gspread_client().open(SPREADSHEET_NAME)
    print(f"SQLite: {db.DB_PATH}")
    print(f"  users: {migrate_users(spreadsheet)} filas (contraseñas cifradas)")

    usernames = [u["username"] for u in db.read_rows("users")]
    default_user = usernames[0] if len(usernames) == 1 else None
    for table in db.TABLES:
        if table == "users":
            continue
        total, kept = migrate_table(spreadsheet, table, default_user)
        print(f"  {table}: {total} filas en Sheets, {kept} válidas")
    for table in db.TABLES:
        print(f"  [SQLite] {table}: {len(db.read_rows(table))} filas")


if __name__ == "__main__":
    main()
