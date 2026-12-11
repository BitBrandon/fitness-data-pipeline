"""Copia de seguridad de la base de datos de Monster App (un solo archivo SQLite).

Uso:  venv\\Scripts\\python.exe scripts\\backup_db.py

- Se puede ejecutar con la app encendida: usa la copia segura de SQLite (no un simple copiar/pegar).
- Comprueba que la copia está sana antes de darla por buena y la deja comprimida.
- Guarda en D:\\MonsterFit-backups si existe el disco D (otro disco = protege si falla C:),
  si no en C:\\MonsterFit\\backups. Cambia el sitio con BACKUP_DIR en el .env.
- Conserva las 12 últimas y borra las más antiguas.
- Las copias NUNCA van a git: contienen datos personales (comidas, dinero...). Restaurar =
  parar la app y copiar el .db descomprimido encima de monsterfit.db.
"""

import gzip
import os
import shutil
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.config import DB_PATH  # noqa: E402

KEEP = 12


def backup_dir() -> Path:
    if os.getenv("BACKUP_DIR"):
        return Path(os.environ["BACKUP_DIR"])
    return Path("D:/MonsterFit-backups") if Path("D:/").exists() else Path("C:/MonsterFit/backups")


def main() -> int:
    source = Path(DB_PATH)
    if not source.exists():
        print(f"No encuentro la base de datos en {source}")
        return 1
    folder = backup_dir()
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H%M")
    tmp, final = folder / f"monsterfit-{stamp}.db", folder / f"monsterfit-{stamp}.db.gz"

    src = sqlite3.connect(f"file:{source.as_posix()}?mode=ro", uri=True)
    dst = sqlite3.connect(tmp)
    try:
        src.backup(dst)  # consistent even while the app is writing
        dst.commit()
        check = dst.execute("PRAGMA integrity_check").fetchone()[0]
        tables = dst.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table'").fetchone()[0]
    finally:
        dst.close()
        src.close()
    if check != "ok":
        tmp.unlink(missing_ok=True)
        print(f"La copia salió dañada ({check}); no la guardo.")
        return 1
    with open(tmp, "rb") as f_in, gzip.open(final, "wb", compresslevel=6) as f_out:
        shutil.copyfileobj(f_in, f_out)
    tmp.unlink()

    old = sorted(folder.glob("monsterfit-*.db.gz"))[:-KEEP]
    for f in old:
        f.unlink()
    print(f"Copia hecha: {final} ({final.stat().st_size / 1024:.0f} KB, {tables} tablas, integridad ok)")
    total = len(list(folder.glob("monsterfit-*.db.gz")))
    print(f"Copias guardadas en {folder}: {total} (se conservan las {KEEP} últimas)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
