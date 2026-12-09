"""Share Monster Finanzas between users (e.g. the couple): both see the same accounts and movements.

    python -m scripts.finance_household link <username> <household_owner>
    python -m scripts.finance_household show <username>

`link pareja brandon` puts "pareja" in brandon's household. On the server:
    docker compose exec backend python -m scripts.finance_household link pareja brandon
"""

import sys

from src.storage import finance as repo
from src.storage.db import init_db
from src.storage.user_auth import normalize_username, user_exists


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    init_db()
    if len(args) == 3 and args[0] == "link":
        user, owner = normalize_username(args[1]), normalize_username(args[2])
        for u in (user, owner):
            if not user_exists(u):
                print(f"El usuario {u} no existe (créalo con scripts.create_user).")
                return 1
        household = repo.household_of(owner)
        repo.link(owner, household)
        repo.link(user, household)
        print(f"{user} comparte ahora las finanzas de {owner}: {', '.join(repo.members(household))}.")
        return 0
    if len(args) == 2 and args[0] == "show":
        h = repo.household_of(normalize_username(args[1]))
        print(f"Hogar {h}: {', '.join(repo.members(h))}")
        return 0
    print(__doc__)
    return 1


if __name__ == "__main__":
    sys.exit(main())
