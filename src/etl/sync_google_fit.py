"""ETL: fetch Google Health (Fitbit watch) data and store it in SQLite."""

import logging

import pandas as pd

from src.api.google_fit_client import (
    fetch_daily_activity,
    fetch_daily_health,
    fetch_heart_rate,
    fetch_sleep,
    fetch_weight,
)
from src.storage.repositories import upsert_dataframe

logger = logging.getLogger(__name__)

# (details key, table, fetch function, label shown in the UI)
STEPS = [
    ("activity",   "daily_activity",   fetch_daily_activity, "Actividad"),
    ("heart_rate", "heart_rate_daily", fetch_heart_rate,     "Pulso"),
    ("sleep",      "sleep",            fetch_sleep,          "Sueño"),
    ("health",     "daily_health",     fetch_daily_health,   "VFC / SpO2 / respiración"),
    ("weight",     "body_weight",      fetch_weight,         "Peso"),
]


def sync_google_health(user_id, days=30, progress=None):
    """Fetch every watch metric and upsert it. Returns {key: {fetched, new, updated[, error]}}.

    progress(pct, message) is called between steps (used by the web sync status).
    A failing step is logged and reported but doesn't stop the others.
    """
    details = {}
    for index, (key, table, fetch, label) in enumerate(STEPS):
        if progress:
            progress(int(index / len(STEPS) * 90), f"Descargando {label.lower()}...")
        try:
            rows = fetch(days=days)
            added, updated = upsert_dataframe(table, pd.DataFrame(rows), user_id) if rows else (0, 0)
            details[key] = {"fetched": len(rows), "new": added, "updated": updated}
            logger.info("[sync:%s] %s: %d fetched, %d new, %d updated", user_id, key, len(rows), added, updated)
        except Exception as e:
            logger.error("[sync:%s] %s error: %s", user_id, key, e)
            details[key] = {"fetched": 0, "new": 0, "updated": 0, "error": str(e)}
    return details


def sync_all_google_fit(user_id, days=30):
    print(f"\nSyncing Google Health data (last {days} days)...")
    for key, d in sync_google_health(user_id, days).items():
        if "error" in d:
            print(f"  {key}: ERROR {d['error']}")
        else:
            print(f"  {key}: {d['fetched']} fetched, {d['new']} new, {d['updated']} updated.")
    print("Google Health sync complete.\n")
