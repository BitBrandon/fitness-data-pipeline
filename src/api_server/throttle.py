"""Brake on wrong passwords: 5 failures from the same address on the same user lock that pair for
5 minutes, then 10, 20, 40… up to a day. A second brake counts every failure of an address
(any user): 20 of them lock the address for 15 minutes. A correct login clears the pair.
The state lives in the database, so restarting the server does not unlock anything.
To unlock by hand (the owner): python -m scripts.unlock_login
"""

import time

from fastapi import Request

from src.storage import db

PAIR_FAILS, PAIR_BASE_S = 5, 5 * 60
IP_FAILS, IP_BASE_S = 20, 15 * 60
MAX_LOCK_S = 24 * 3600
FORGET_FAILS_S = 3600           # failures older than this stop counting
FORGET_STRIKES_S = 24 * 3600    # a day without failures wipes the escalation


def client_ip(request: Request) -> str:
    """Address of the caller. Behind our own proxy (Tailscale / Next) the real one is in X-Forwarded-For."""
    host = request.client.host if request.client else "?"
    if host in ("127.0.0.1", "::1"):
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return host


def _get(conn, key):
    row = conn.execute("SELECT * FROM login_throttle WHERE key = ?", [key]).fetchone()
    return dict(row) if row else {"key": key, "fails": 0, "strikes": 0, "locked_until": 0, "last_fail": 0}


def _put(conn, r):
    conn.execute("INSERT OR REPLACE INTO login_throttle (key, fails, strikes, locked_until, last_fail) VALUES (?, ?, ?, ?, ?)",
                 [r["key"], r["fails"], r["strikes"], r["locked_until"], r["last_fail"]])


def keys(username: str, ip: str):
    return f"{username}|{ip}", f"ip|{ip}"


def seconds_locked(username: str, ip: str, now=None) -> int:
    """How many seconds until this attempt is allowed (0 = allowed now)."""
    now = now or time.time()
    with db.connect() as conn:
        left = max(_get(conn, k)["locked_until"] - now for k in keys(username, ip))
    return max(0, int(left) + 1) if left > 0 else 0


def record_failure(username: str, ip: str, now=None):
    now = now or time.time()
    pair, address = keys(username, ip)
    with db.connect() as conn:
        for key, limit, base in ((pair, PAIR_FAILS, PAIR_BASE_S), (address, IP_FAILS, IP_BASE_S)):
            r = _get(conn, key)
            if now - r["last_fail"] > FORGET_STRIKES_S:
                r["strikes"] = 0
            if now - r["last_fail"] > FORGET_FAILS_S:
                r["fails"] = 0
            r["fails"] += 1
            r["last_fail"] = now
            if r["fails"] >= limit:
                r["locked_until"] = now + min(base * 2 ** r["strikes"], MAX_LOCK_S)
                r["strikes"] += 1
                r["fails"] = 0
            _put(conn, r)


def record_success(username: str, ip: str):
    with db.connect() as conn:
        conn.execute("DELETE FROM login_throttle WHERE key = ?", [keys(username, ip)[0]])


def reset_all():
    with db.connect() as conn:
        return conn.execute("DELETE FROM login_throttle").rowcount
