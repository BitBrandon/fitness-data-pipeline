"""Quita los bloqueos de inicio de sesión (tras demasiados intentos fallidos).

    python -m scripts.unlock_login
"""

from src.api_server import throttle
from src.storage.db import init_db

if __name__ == "__main__":
    init_db()
    print(f"Bloqueos quitados: {throttle.reset_all()}")
