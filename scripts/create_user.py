"""Create a Monster Fit user, or set a new password for an existing one.

    python -m scripts.create_user <username>

The password is asked without showing it on screen.
"""

import getpass
import sys

from src.storage.db import init_db
from src.storage.user_auth import create_user, get_users, normalize_username, set_user_password, user_exists


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1:
        print(__doc__)
        return 1
    username = normalize_username(args[0])
    if not username:
        print("El nombre de usuario no puede estar vacío.")
        return 1

    init_db()
    exists = user_exists(username)
    password = getpass.getpass(f"Nueva contraseña para {username}: ")
    if len(password) < 8:
        print("La contraseña debe tener al menos 8 caracteres.")
        return 1
    if getpass.getpass("Repítela: ") != password:
        print("No coinciden.")
        return 1

    if exists:
        set_user_password(username, password)
        print(f"Contraseña de {username} cambiada.")
    else:
        # the very first user is the administrator of the Guarida
        create_user(username, password, role="user" if get_users() else "admin")
        print(f"Usuario {username} creado.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
