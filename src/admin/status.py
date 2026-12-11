"""Health of the Guarida's server, for the admin panel: is everything on, are the outside services
answering, is there a recent backup, is the disk filling up. Never returns secret values."""

import os
import shutil
import socket
import sqlite3
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import requests

from src.api_server import throttle
from src.config import DB_PATH
from src.nutrition.foods import USER_AGENT
from src.storage import db

STARTED = time.time()
_cache = {"at": 0.0, "value": None}
CACHE_S = 45


def _ago(seconds):
    s = int(seconds)
    if s < 90:
        return f"{s} s"
    if s < 5400:
        return f"{s // 60} min"
    if s < 172800:
        return f"{s // 3600} h"
    return f"{s // 86400} días"


def _check(key, label, ok, detail=""):
    return {"key": key, "label": label, "ok": ok, "detail": detail}


def _http_ok(url, headers=None, timeout=4):
    """(ok, detail) for a GET with a short timeout."""
    t0 = time.time()
    try:
        r = requests.get(url, headers=headers or {}, timeout=timeout)
        ms = int((time.time() - t0) * 1000)
        return r.status_code < 400, f"responde en {ms} ms" if r.status_code < 400 else f"error {r.status_code}"
    except requests.RequestException:
        return False, "no responde"


def _web():
    try:
        with socket.create_connection(("127.0.0.1", 3000), timeout=2):
            return _check("web", "Web de la Guarida", True, "puerto 3000 abierto")
    except OSError:
        return _check("web", "Web de la Guarida", False, "puerto 3000 cerrado")


def _database():
    try:
        conn = sqlite3.connect(f"file:{Path(DB_PATH).as_posix()}?mode=ro", uri=True, timeout=5)
        result = conn.execute("PRAGMA quick_check").fetchone()[0]
        tables = conn.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table'").fetchone()[0]
        conn.close()
        mb = Path(DB_PATH).stat().st_size / 1_048_576
        return _check("db", "Base de datos", result == "ok", f"{mb:.1f} MB · {tables} tablas · {'íntegra' if result == 'ok' else result}")
    except (sqlite3.Error, OSError) as e:
        return _check("db", "Base de datos", False, str(e)[:80])


def _backup():
    folder = Path(os.getenv("BACKUP_DIR") or ("D:/MonsterFit-backups" if Path("D:/").exists() else "C:/MonsterFit/backups"))
    files = sorted(folder.glob("monsterfit-*.db.gz"), key=lambda f: f.stat().st_mtime) if folder.exists() else []
    if not files:
        return _check("backup", "Copia de seguridad", False, "ninguna copia todavía")
    age = time.time() - files[-1].stat().st_mtime
    return _check("backup", "Copia de seguridad", age < 8 * 86400, f"la última, hace {_ago(age)} ({len(files)} guardadas)")


def _disks():
    out = []
    for letter in ("C", "D"):
        root = Path(f"{letter}:/")
        if root.exists():
            u = shutil.disk_usage(root)
            out.append((letter, u.free / 1e9, u.total / 1e9))
    low = [d for d in out if d[1] < 10]
    return _check("disk", "Disco", not low, " · ".join(f"{l}: {free:.0f} GB libres de {total:.0f}" for l, free, total in out))


def _tailscale():
    exe = shutil.which("tailscale") or r"C:\Program Files\Tailscale\tailscale.exe"
    if not Path(exe).exists():
        return _check("tailscale", "Tailscale", None, "no instalado en este equipo")
    try:
        import json
        data = json.loads(subprocess.run([exe, "status", "--json"], capture_output=True, text=True, timeout=5).stdout or "{}")
        state = data.get("BackendState")
        peers = [p for p in (data.get("Peer") or {}).values() if p.get("Online")]
        return _check("tailscale", "Tailscale", state == "Running", f"{state} · {len(peers)} dispositivo(s) conectado(s)")
    except (subprocess.SubprocessError, OSError, ValueError):
        return _check("tailscale", "Tailscale", False, "no he podido consultarlo")


def _sync():
    from src.api_server.routes.sync import _status
    if not _status:
        return _check("sync", "Reloj (Google Fit)", None, "aún no ha sincronizado desde que arrancó el servidor")
    bad = {u: s for u, s in _status.items() if s.get("state") == "error"}
    if bad:
        return _check("sync", "Reloj (Google Fit)", False, "error: " + "; ".join(f"{u}: {str(s.get('error'))[:60]}" for u, s in bad.items()))
    return _check("sync", "Reloj (Google Fit)", True, ", ".join(f"{u}: {s.get('state')}" for u, s in _status.items()))


def _security():
    now = time.time()
    with db.connect() as conn:
        locked = conn.execute("SELECT COUNT(*) FROM login_throttle WHERE locked_until > ?", [now]).fetchone()[0]
        users = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    return _check("security", "Inicios de sesión", locked == 0, f"{users} usuario(s) · {locked} bloqueo(s) activo(s)")


def _keys():
    have = {name: bool(os.getenv(var)) for name, var in (("Groq", "GROQ_API_KEY"), ("Claude", "ANTHROPIC_API_KEY"))}
    return _check("keys", "Claves de IA", have["Groq"] or have["Claude"], " · ".join(f"{n}: {'sí' if v else 'no'}" for n, v in have.items()))


def collect(force=False):
    if not force and _cache["value"] and time.time() - _cache["at"] < CACHE_S:
        return _cache["value"]
    groq_key = os.getenv("GROQ_API_KEY")
    with ThreadPoolExecutor(max_workers=4) as pool:
        groq = pool.submit(_http_ok, "https://api.groq.com/openai/v1/models", {"Authorization": f"Bearer {groq_key}"}) if groq_key else None
        off = pool.submit(_http_ok, "https://world.openfoodfacts.org/api/v2/product/3017620422003?fields=code", {"User-Agent": USER_AGENT})
        ts = pool.submit(_tailscale)
        web = pool.submit(_web)
        g = groq.result() if groq else (None, "sin clave")
        o = off.result()
        checks = [
            _check("api", "Servidor (API)", True, f"en marcha desde hace {_ago(time.time() - STARTED)}"),
            web.result(), _database(), _backup(), _disks(),
            _check("groq", "IA (Groq)", g[0], g[1]),
            _check("off", "Open Food Facts", o[0], o[1]),
            _sync(), ts.result(), _security(), _keys(),
        ]
    bad = [c for c in checks if c["ok"] is False]
    value = {"checked_at": datetime.now().isoformat(timespec="seconds"), "all_ok": not bad, "problems": len(bad), "checks": checks}
    _cache.update(at=time.time(), value=value)
    return value
