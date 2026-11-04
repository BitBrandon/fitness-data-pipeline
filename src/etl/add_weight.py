from datetime import datetime

from src.storage import db


def add_weight(weight, user_id):
    """Log today's weight manually (overwrites today's entry if there is one)."""
    date = datetime.now().strftime("%Y-%m-%d")
    db.write_rows("body_weight", [{
        "user_id": str(user_id),
        "date": date,
        "weight": float(weight),
        "source": "manual",
    }])
    print(f"Added weight: {weight} kg on {date} for {user_id}")


def weight_logged_today(user_id):
    today = datetime.now().strftime("%Y-%m-%d")
    return any(r["date"] == today for r in db.read_rows("body_weight", user_id=user_id))
