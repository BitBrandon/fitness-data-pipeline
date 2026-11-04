import base64
import hashlib
import hmac
import os

from src.storage import db


def normalize_username(username):
    return str(username).strip().lower()


# ── Password hashing (stdlib scrypt, no extra dependency) ────────────────────

_SCRYPT = {"n": 2**14, "r": 8, "p": 1, "dklen": 32}


def hash_password(password):
    salt = os.urandom(16)
    digest = hashlib.scrypt(str(password).encode(), salt=salt, **_SCRYPT)
    return "scrypt$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(digest).decode()


def verify_password(password, stored_hash):
    try:
        _, salt_b64, digest_b64 = str(stored_hash).split("$")
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(digest_b64)
    except ValueError:
        return False
    digest = hashlib.scrypt(str(password).encode(), salt=salt, **_SCRYPT)
    return hmac.compare_digest(digest, expected)


# ── Users table ──────────────────────────────────────────────────────────────

def get_users():
    return db.read_rows("users", order_by="username")


def get_user_record(username):
    normalized_username = normalize_username(username)

    for record in get_users():
        if normalize_username(record.get("username")) == normalized_username:
            return record

    return None


def user_exists(username):
    return get_user_record(username) is not None


def create_user(username, password):
    normalized_username = normalize_username(username)

    if not normalized_username:
        raise ValueError("Username cannot be empty")

    if user_exists(normalized_username):
        return False

    db.write_rows("users", [{
        "username": normalized_username,
        "password_hash": hash_password(password),
        "csv_path": "",
        "hevy_api_key": "",
    }], mode="ignore")
    return True


def set_user_password(username, password):
    db.write_rows("users", [{
        "username": normalize_username(username),
        "password_hash": hash_password(password),
    }])


def validate_user_password(username, password):
    record = get_user_record(username)

    if not record:
        return False

    return verify_password(password, record.get("password_hash"))


def get_user_hevy_api_key(username: str) -> str | None:
    """Return the user's Hevy API key, or None if not set."""
    record = get_user_record(username)
    if not record:
        return None
    key = str(record.get("hevy_api_key") or "").strip()
    return key or None


def get_user_csv_path(username):
    record = get_user_record(username)

    if not record:
        return None

    csv_path = str(record.get("csv_path") or "").strip()
    return csv_path or None


def set_user_csv_path(username, csv_path):
    if not user_exists(username):
        return False

    db.write_rows("users", [{
        "username": normalize_username(username),
        "csv_path": str(csv_path).strip(),
    }])
    return True


def get_or_prompt_csv_path(username):
    csv_path = get_user_csv_path(username)

    if csv_path:
        return csv_path

    while True:
        csv_path = str(input("Path to your CSV file: ")).strip()

        if not csv_path:
            print("CSV path cannot be empty.")
            continue

        set_user_csv_path(username, csv_path)
        return csv_path


def authenticate_user():
    while True:
        username = normalize_username(input("Username: "))

        if not username:
            print("Username cannot be empty.")
            continue

        if user_exists(username):
            for attempt in range(3):
                password = input("Password: ")

                if validate_user_password(username, password):
                    return username

                remaining = 2 - attempt
                if remaining > 0:
                    print(f"Contraseña incorrecta. {remaining} intento(s) restante(s).")
                else:
                    print("Demasiados intentos fallidos. Prueba de nuevo con otro usuario.")
                    return None

        create_choice = input("User does not exist. Create it? (y/n): ").strip().lower()

        if create_choice == "y":
            password = input("Choose a password: ")
            create_user(username, password)
            return username

        if create_choice == "n":
            retry_choice = input("Try again? (y/n): ").strip().lower()

            if retry_choice == "n":
                return None
