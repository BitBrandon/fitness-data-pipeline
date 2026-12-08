"""Google Health API v4 client with OAuth2 (installed app flow)."""

import logging
import os
from datetime import datetime, timedelta, timezone

import requests
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow

from src.config import GOOGLE_TOKEN_FILE

logger = logging.getLogger(__name__)

SCOPES = [
    "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
    "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
    "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
]

TOKEN_FILE = GOOGLE_TOKEN_FILE
HEALTH_API = "https://health.googleapis.com/v4"

# Sanity bounds — values outside these are data errors
_MAX_HR_BPM    = 250    # no human heart beats above this
_MIN_HR_BPM    = 20     # below this is a sensor error
_MAX_KCAL_DAY  = 8_000  # no normal day exceeds this
_MAX_SLEEP_H   = 20     # sleeping more than this is an error
_MIN_SLEEP_MIN = 30     # ignore fragments under 30 min


def _client_config():
    return {
        "installed": {
            "client_id": os.environ["GOOGLE_CLIENT_ID"],
            "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
            "redirect_uris": ["http://localhost"],
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
        }
    }


def get_credentials(interactive: bool = False):
    """Load (and refresh) the saved Google token.

    Only the explicit login command opens a browser (interactive=True). Background syncs
    never do: on a headless server a browser login would hang forever, so they fail fast.
    """
    creds = None

    if TOKEN_FILE.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN_FILE), SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        elif interactive:
            flow = InstalledAppFlow.from_client_config(_client_config(), SCOPES)
            creds = flow.run_local_server(port=8080)
        else:
            raise FileNotFoundError(
                f"No valid Google token at {TOKEN_FILE}. Log in once with: python -m src.api.google_fit_client"
            )

        TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
        TOKEN_FILE.write_text(creds.to_json())

    return creds


def _civil_dt(dt):
    return {
        "date": {"year": dt.year, "month": dt.month, "day": dt.day},
        "time": {"hours": 0, "minutes": 0, "seconds": 0},
    }


# Max range per dailyRollUp request (developers.google.com/health/data-types):
# 90 days for most types, 14 for these. Wider ranges return 400/500.
_MAX_DAYS_PER_REQUEST = 60
_SHORT_RANGE_TYPES = {"heart-rate", "total-calories", "active-minutes"}
_SHORT_RANGE_DAYS = 14


def _daily_rollup_single(creds, data_type, start_dt, end_dt) -> list:
    """Ranged POST to dailyRollUp, following nextPageToken (heart-rate pages at 14 days)."""
    body = {"range": {"start": _civil_dt(start_dt), "end": _civil_dt(end_dt)}}
    points: list = []
    while True:
        resp = requests.post(
            f"{HEALTH_API}/users/me/dataTypes/{data_type}/dataPoints:dailyRollUp",
            headers={"Authorization": f"Bearer {creds.token}"},
            json=body,
            timeout=30,
        )
        resp.raise_for_status()
        raw = resp.json()
        points.extend(raw.get("rollupDataPoints", []))
        if not raw.get("nextPageToken"):
            return points
        body["pageToken"] = raw["nextPageToken"]


def _daily_rollup(creds, data_type, days) -> list:
    """Fetch daily rollup, chunking into windows to stay within API limits."""
    now    = datetime.now(timezone.utc)
    end_dt = now + timedelta(days=1)
    all_points: list = []
    max_days_per_request = _SHORT_RANGE_DAYS if data_type in _SHORT_RANGE_TYPES else _MAX_DAYS_PER_REQUEST

    # Walk backwards in chunks
    remaining = days
    chunk_end = end_dt
    while remaining > 0:
        chunk_days  = min(remaining, max_days_per_request)
        chunk_start = chunk_end - timedelta(days=chunk_days)
        pts = _daily_rollup_single(creds, data_type, chunk_start, chunk_end)
        logger.info("[google-health] %s chunk %d days → %d points", data_type, chunk_days, len(pts))
        all_points.extend(pts)
        chunk_end  = chunk_start
        remaining -= chunk_days

    # Deduplicate by date (keep last occurrence)
    by_date: dict[str, dict] = {_point_date(p): p for p in all_points}
    result = [by_date[d] for d in sorted(by_date)]
    logger.info("[google-health] %s total → %d unique days", data_type, len(result))
    return result


def _point_date(point):
    d = point["civilStartTime"]["date"]
    return f"{d['year']:04d}-{d['month']:02d}-{d['day']:02d}"


def _fetch_rollup_by_date(creds, slug, days) -> dict:
    """Daily rollup as {date: point}; {} if the data type is unavailable."""
    try:
        return {_point_date(p): p for p in _daily_rollup(creds, slug, days)}
    except requests.HTTPError as e:
        logger.warning("[google-health] '%s' not available: %s", slug, e)
        return {}


def _kcal(points, date, field) -> float:
    """kcalSum for a date, or 0 if missing / outside sanity bounds."""
    if date not in points:
        return 0.0
    value = float(points[date].get(field, {}).get("kcalSum", 0) or 0)
    if value > _MAX_KCAL_DAY:
        logger.warning("[activity] date=%s %s=%.0f exceeds max %d — skipping. point=%s",
                       date, field, value, _MAX_KCAL_DAY, points[date])
        return 0.0
    return round(value, 1)


def _sum_active_minutes(point):
    """Sum MODERATE + VIGOROUS active minutes from rollup."""
    levels = (
        point.get("activeMinutes", {})
             .get("activeMinutesRollupByActivityLevel", [])
    )
    total = 0
    for lvl in levels:
        if lvl.get("activityLevel") in ("MODERATE", "VIGOROUS"):
            total += int(lvl.get("activeMinutesSum", 0))
    return total


def _azm(points, date) -> dict:
    """Active Zone Minutes per heart-rate zone, as reported by the API."""
    azm = points.get(date, {}).get("activeZoneMinutes", {})
    fat_burn = int(azm.get("sumInFatBurnHeartZone", 0) or 0)
    cardio   = int(azm.get("sumInCardioHeartZone", 0) or 0)
    peak     = int(azm.get("sumInPeakHeartZone", 0) or 0)
    return {
        "azm_total":    fat_burn + cardio + peak,
        "azm_fat_burn": fat_burn,
        "azm_cardio":   cardio,
        "azm_peak":     peak,
    }


def fetch_daily_activity(days=30):
    """Return list of dicts with date, steps, calories (total, as Fitbit shows), active_calories,
    active_minutes, distance_km and active zone minutes."""
    creds = get_credentials()

    steps_points  = {_point_date(p): p for p in _daily_rollup(creds, "steps", days)}
    total_points  = _fetch_rollup_by_date(creds, "total-calories", days)        # BMR + active
    active_cal_pts = _fetch_rollup_by_date(creds, "active-energy-burned", days)  # active only
    active_points = _fetch_rollup_by_date(creds, "active-minutes", days)
    distance_pts  = _fetch_rollup_by_date(creds, "distance", days)
    azm_points    = _fetch_rollup_by_date(creds, "active-zone-minutes", days)

    all_dates = sorted(set(steps_points) | set(total_points))
    rows = []

    for date in all_dates:
        steps = int(steps_points[date].get("steps", {}).get("countSum", 0)) if date in steps_points else 0
        calories = _kcal(total_points, date, "totalCalories")
        active_calories = _kcal(active_cal_pts, date, "activeEnergyBurned")
        active_minutes = _sum_active_minutes(active_points[date]) if date in active_points else 0
        distance_mm = float(distance_pts.get(date, {}).get("distance", {}).get("millimetersSum", 0) or 0)

        if steps == 0 and calories == 0.0:
            continue

        rows.append({
            "date":            date,
            "steps":           steps,
            "calories":        calories,
            "active_minutes":  active_minutes,
            "active_calories": active_calories,
            "distance_km":     round(distance_mm / 1_000_000, 2),
            **_azm(azm_points, date),
        })

    logger.info("[activity] returning %d rows for %d days", len(rows), days)
    return rows


def _fetch_hr_points(creds, days) -> list:
    """Return heart-rate rollup points or [] on failure. Never raises."""
    try:
        pts = _daily_rollup(creds, "heart-rate", days)
        logger.info("[heart-rate] %d points", len(pts))
        return pts
    except Exception as e:
        logger.warning("[heart-rate] fetch failed: %s", e)
        return []


def fetch_heart_rate(days=30):
    """Return list of dicts with date, hr_avg, hr_max, hr_min, resting_hr."""
    creds = get_credentials()
    all_points = _fetch_hr_points(creds, days)
    resting = {
        d: float(v["beatsPerMinute"])
        for d, v in _list_daily(creds, "daily-resting-heart-rate", "dailyRestingHeartRate", days).items()
        if v.get("beatsPerMinute")
    }

    # Deduplicate by date — keep the most recent occurrence (last in list)
    by_date: dict[str, dict] = {}
    for point in all_points:
        by_date[_point_date(point)] = point

    rows = []
    for date, point in sorted(by_date.items()):
        hr = point.get("heartRate", {})
        avg = hr.get("beatsPerMinuteAvg", 0)
        if not avg:
            logger.info("[heart-rate] date=%s no beatsPerMinuteAvg, point=%s", date, point)
            continue

        avg_f = float(avg)
        if avg_f > _MAX_HR_BPM or avg_f < _MIN_HR_BPM:
            logger.warning("[heart-rate] date=%s hr_avg=%.1f outside bounds [%d,%d] — "
                           "skipping. Full point=%s",
                           date, avg_f, _MIN_HR_BPM, _MAX_HR_BPM, point)
            continue

        rows.append({
            "date":       date,
            "hr_avg":     round(avg_f, 1),
            "hr_max":     round(float(hr.get("beatsPerMinuteMax", avg_f)), 1),
            "hr_min":     round(float(hr.get("beatsPerMinuteMin", avg_f)), 1),
            "resting_hr": resting.get(date),
        })

    logger.info("[heart-rate] returning %d valid rows (skipped out-of-bounds)", len(rows))
    return rows


def _parse_utc(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _local_dt(utc_str: str, offset_str: str) -> datetime:
    """UTC timestamp shifted by the API's per-point offset (e.g. '3600s') → local wall time."""
    offset_s = int(float((offset_str or "0s").rstrip("s")))
    return _parse_utc(utc_str) + timedelta(seconds=offset_s)


def _minutes(v) -> int:
    """Some older Fitbit points report these fields in seconds; > 1440 can't be valid minutes."""
    v = int(v or 0)
    return v // 60 if v > 24 * 60 else v


def _list_points(creds, data_type, cutoff_date, date_of) -> list:
    """Page through a dataType's dataPoints (newest first) until a page reaches cutoff_date.

    date_of(point) → 'YYYY-MM-DD...' string; ISO strings compare correctly as text.
    """
    points: list = []
    page_token = None
    while True:
        params = {"pageToken": page_token} if page_token else {}
        resp = requests.get(
            f"{HEALTH_API}/users/me/dataTypes/{data_type}/dataPoints",
            headers={"Authorization": f"Bearer {creds.token}"},
            params=params,
            timeout=30,
        )
        resp.raise_for_status()
        raw = resp.json()
        page = raw.get("dataPoints", [])
        points.extend(page)
        page_token = raw.get("nextPageToken")

        oldest = min((date_of(p) for p in page), default="")
        if not page_token or not oldest or oldest < cutoff_date:
            break

    logger.info("[google-health] %s list → %d dataPoints", data_type, len(points))
    return points


def _list_sleep_points(creds, cutoff) -> list:
    return _list_points(
        creds, "sleep", cutoff.strftime("%Y-%m-%d"),
        lambda p: p.get("sleep", {}).get("interval", {}).get("startTime", ""),
    )


def _civil_date(d) -> str:
    return f"{d['year']:04d}-{d['month']:02d}-{d['day']:02d}"


def _list_daily(creds, data_type, field, days) -> dict:
    """List a 'Daily' data type (one point per day) as {date: payload}; {} on failure."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        points = _list_points(creds, data_type, cutoff, lambda p: _civil_date(p[field]["date"]))
    except (requests.HTTPError, KeyError) as e:
        logger.warning("[google-health] '%s' not available: %s", data_type, e)
        return {}
    by_date = {_civil_date(p[field]["date"]): p[field] for p in points if field in p}
    return {d: v for d, v in by_date.items() if d >= cutoff}


def fetch_daily_health(days=30):
    """Return list of dicts with date, hrv_ms, spo2_avg/min/max, respiratory_rate."""
    creds = get_credentials()
    hrv  = _list_daily(creds, "daily-heart-rate-variability", "dailyHeartRateVariability", days)
    spo2 = _list_daily(creds, "daily-oxygen-saturation", "dailyOxygenSaturation", days)
    resp = _list_daily(creds, "daily-respiratory-rate", "dailyRespiratoryRate", days)

    rows = []
    for date in sorted(set(hrv) | set(spo2) | set(resp)):
        h, s, r = hrv.get(date, {}), spo2.get(date, {}), resp.get(date, {})
        rows.append({
            "date":             date,
            "hrv_ms":           h.get("averageHeartRateVariabilityMilliseconds"),
            "spo2_avg":         s.get("averagePercentage"),
            "spo2_min":         s.get("lowerBoundPercentage"),
            "spo2_max":         s.get("upperBoundPercentage"),
            "respiratory_rate": r.get("breathsPerMinute"),
        })
    logger.info("[health] returning %d rows", len(rows))
    return rows


def fetch_weight(days=90):
    """Return list of dicts with date, weight (kg) logged in Google Health / Fitbit.

    Several entries on one day → keep the latest.
    """
    creds = get_credentials()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")

    def date_of(p):
        return _civil_date(p["weight"]["sampleTime"]["civilTime"]["date"])

    try:
        points = _list_points(creds, "weight", cutoff, date_of)
    except requests.HTTPError as e:
        logger.warning("[weight] not available: %s", e)
        return []

    by_date: dict[str, tuple] = {}
    for p in points:
        sample = p.get("weight", {})
        grams = sample.get("weightGrams")
        if not grams:
            continue
        date = date_of(p)
        when = sample["sampleTime"].get("physicalTime", "")
        if date not in by_date or when > by_date[date][0]:
            by_date[date] = (when, round(float(grams) / 1000, 1))

    rows = [{"date": d, "weight": w, "source": "google_health"}
            for d, (_, w) in sorted(by_date.items()) if d >= cutoff]
    logger.info("[weight] returning %d rows", len(rows))
    return rows


def fetch_sleep(days=30):
    """Return list of dicts with date, duration_hours, deep_min, light_min, rem_min, awake_min.

    date = local wake-up day (as Fitbit shows it); duration = time asleep, not time in bed.
    """
    creds = get_credentials()

    now    = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=days)
    rows_by_date: dict[str, dict] = {}

    for point in _list_sleep_points(creds, cutoff):
        sleep    = point.get("sleep", {})
        interval = sleep.get("interval", {})
        start_str = interval.get("startTime", "")
        end_str   = interval.get("endTime", "")

        if not start_str or not end_str:
            continue

        start_dt = _parse_utc(start_str)
        if start_dt < cutoff:
            continue
        end_dt = _parse_utc(end_str)

        summary = sleep.get("summary", {})
        summary_stages = {
            s["type"]: _minutes(s.get("minutes", 0))
            for s in summary.get("stagesSummary", [])
        }

        if summary_stages:
            total_min = _minutes(summary.get("minutesAsleep") or summary.get("minutesInSleepPeriod", 0))
            deep_min  = summary_stages.get("DEEP", 0)
            light_min = summary_stages.get("LIGHT", 0)
            rem_min   = summary_stages.get("REM", 0)
            awake_min = summary_stages.get("AWAKE", 0)
        else:
            total_min = int((end_dt - start_dt).total_seconds() / 60)
            stage_totals = {"AWAKE": 0.0, "LIGHT": 0.0, "DEEP": 0.0, "REM": 0.0}
            for stage in sleep.get("stages", []):
                s = datetime.fromisoformat(stage["startTime"].replace("Z", "+00:00"))
                e = datetime.fromisoformat(stage["endTime"].replace("Z", "+00:00"))
                t = stage.get("type", "LIGHT").upper()
                if t in stage_totals:
                    stage_totals[t] += (e - s).total_seconds() / 60
            deep_min  = round(stage_totals["DEEP"])
            light_min = round(stage_totals["LIGHT"])
            rem_min   = round(stage_totals["REM"])
            awake_min = round(stage_totals["AWAKE"])

        if total_min < _MIN_SLEEP_MIN:
            logger.debug("[sleep] skipping fragment total_min=%d < %d", total_min, _MIN_SLEEP_MIN)
            continue

        duration_h = round(total_min / 60, 2)
        if duration_h > _MAX_SLEEP_H:
            logger.warning("[sleep] date=%s duration=%.1fh exceeds max %d — skipping. point=%s",
                           start_dt.date(), duration_h, _MAX_SLEEP_H, point)
            continue

        date_str = _local_dt(end_str, interval.get("endUtcOffset")).strftime("%Y-%m-%d")
        # Keep the longest sleep session per day (the main sleep, not naps)
        existing = rows_by_date.get(date_str)
        if existing is None or total_min > existing["_total_min"]:
            rows_by_date[date_str] = {
                "date":           date_str,
                "duration_hours": duration_h,
                "deep_min":       deep_min,
                "light_min":      light_min,
                "rem_min":        rem_min,
                "awake_min":      awake_min,
                "_total_min":     total_min,
            }

    rows = []
    for row in sorted(rows_by_date.values(), key=lambda r: r["date"]):
        row.pop("_total_min", None)
        rows.append(row)

    logger.info("[sleep] returning %d valid sessions", len(rows))
    return rows


if __name__ == "__main__":
    # First login (opens the browser). On the headless server, run it on a PC and copy the token file.
    get_credentials(interactive=True)
    print(f"Token saved to {TOKEN_FILE}")
