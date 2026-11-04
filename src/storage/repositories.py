"""Repository helpers — SQLite-backed tables (see src/storage/db.py).

Function names are kept from the Google Sheets era so ETL code doesn't change.
"""

import math

from src.storage import db

# Google Sheets spreadsheet, kept only as a read-only backup / migration source
SPREADSHEET_NAME = "fitness_data"


def _clean(value):
    """pandas/numpy values → plain Python; NaN → None."""
    if value is None:
        return None
    if hasattr(value, "item"):  # numpy scalar
        value = value.item()
    if isinstance(value, float) and math.isnan(value):
        return None
    return value


def _records(df, user_id):
    rows = []
    for record in df.to_dict("records"):
        row = {k: _clean(v) for k, v in record.items()}
        row["user_id"] = str(user_id)
        rows.append(row)
    return rows


def _key_column(table):
    """Second key column (date/week/exercise) used to tell new rows from updates."""
    _, key = db.TABLES[table]
    return key[1]


def append_new_dataframe(worksheet_name, df, user_id, key_columns=None, legacy_key_columns=None):
    """Insert rows whose key is not already stored; existing rows are kept as-is."""
    if df.empty:
        return 0
    return db.write_rows(worksheet_name, _records(df, user_id), mode="ignore")


def upsert_dataframe(worksheet_name, df, user_id, key_columns=None):
    """Insert new rows and update existing ones (today's steps keep growing).

    Returns (added, updated).
    """
    if df.empty:
        return 0, 0
    rows = _records(df, user_id)
    column = _key_column(worksheet_name)
    before = db.existing_values(worksheet_name, user_id, column)
    db.write_rows(worksheet_name, rows, mode="upsert")
    added = sum(1 for r in rows if r.get(column) not in before)
    return added, len(rows) - added


def get_user_rows(table, user_id):
    """All rows of a table for one user, oldest first."""
    order_by = "week" if table == "weekly_volume" else "date"
    return db.read_rows(table, user_id=user_id, order_by=order_by)
