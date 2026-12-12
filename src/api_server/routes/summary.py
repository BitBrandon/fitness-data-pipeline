"""Home summary: how the last 7 days went compared with the 7 before, and the mood of each monster."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends

from src.api_server.deps import get_current_user
from src.finance import service as finance
from src.nutrition import service as nutrition
from src.pantry import service as pantry
from src.storage import finance as households
from src.storage import repositories, training
from src.training import extra

router = APIRouter(prefix="/summary", tags=["summary"])
STEP_GOAL = 8000  # soft reference for the monster's mood, not a stored goal


def _avg(values):
    values = [v for v in values if v is not None]
    return round(sum(values) / len(values)) if values else None


def _money(household_id, start, end):
    cats = {c["category_id"]: c for c in finance.categories(household_id)}
    spent = 0.0
    for m in finance.repo.movements(household_id, start=start.isoformat(), end=end.isoformat(), limit=100_000):
        if m["amount"] < 0 and cats.get(m["category_id"], {}).get("kind") != "traspaso":
            spent -= m["amount"]
    return round(spent, 2)


@router.get("/week")
def week(username: str = Depends(get_current_user)):
    today = date.today()
    this_start, prev_start, prev_end = today - timedelta(days=6), today - timedelta(days=13), today - timedelta(days=7)
    inside = lambda d, a, b: a.isoformat() <= str(d)[:10] <= b.isoformat()

    n = nutrition.weekly(username)
    activity = repositories.get_user_rows("daily_activity", username)
    steps_now = _avg([r.get("steps") for r in activity if inside(r["date"], this_start, today) and r.get("steps")])
    steps_prev = _avg([r.get("steps") for r in activity if inside(r["date"], prev_start, prev_end) and r.get("steps")])
    sessions = training.list_sessions(username, limit=400)
    trained_now = sum(1 for s in sessions if inside(s["started_at"], this_start, today))
    trained_prev = sum(1 for s in sessions if inside(s["started_at"], prev_start, prev_end))
    extras = extra.listing(username, prev_start.isoformat(), today.isoformat())
    trained_now += sum(1 for e in extras if inside(e["date"], this_start, today))
    trained_prev += sum(1 for e in extras if inside(e["date"], prev_start, prev_end))
    trained_today = any(str(s["started_at"])[:10] == today.isoformat() for s in sessions) or any(e["date"] == today.isoformat() for e in extras)
    steps_today = next((r.get("steps") or 0 for r in activity if r["date"] == today.isoformat()), 0)

    hid = households.household_of(username)
    has_money = bool(finance.repo.list_rows("fin_accounts", hid, "position"))
    spent_now = _money(hid, this_start, today) if has_money else None
    spent_prev = _money(hid, prev_start, prev_end) if has_money else None

    # monsters' mood
    low = [i for i in pantry.list_items(hid) if i["low"] and not i["on_list"]]
    over, money_mood = [], "normal"
    if has_money:
        dash = finance.dashboard(hid)
        over = [c for c in dash["by_category"] if c["budget"] and c["spent"] > c["budget"]]
        month, prev = dash["month"], dash["prev_month"]
        pace_high = prev["spent_same_period"] > 0 and month["spent"] > prev["spent_same_period"] * 1.1   # spending faster than last month
        if over or dash["balance"] < 0 or (month["saved"] < 0 and pace_high):
            money_mood = "angry"                      # over a budget, overdrawn, or in the red and spending faster than before
        elif month["saved"] < 0:
            money_mood = "worried"                    # in the red this month (normal until payday), pace as usual
        elif month["spent"] > 0:
            money_mood = "happy"
    moods = {
        "fit": "happy" if trained_today or steps_today >= STEP_GOAL else "normal",
        "finanzas": money_mood,
        "compra": "worried" if len(low) >= 3 else "normal",
    }
    return {
        "nutrition": {"days_logged": n["this_week"]["days_logged"], "avg_kcal": n["this_week"]["avg_kcal"],
                      "avg_protein_g": n["this_week"]["avg_protein_g"], "prev_avg_kcal": n["prev_week"]["avg_kcal"]},
        "training": {"sessions": trained_now, "prev_sessions": trained_prev},
        "activity": {"avg_steps": steps_now, "prev_avg_steps": steps_prev},
        "money": {"spent": spent_now, "prev_spent": spent_prev},
        "expiring": pantry.expiring(hid),
        "injury": extra.get_pref(username, "injury"),
        "extra_kcal_today": round(sum(e["kcal"] for e in extras if e["date"] == today.isoformat())),
        "moods": moods,
    }
