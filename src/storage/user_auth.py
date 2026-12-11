import base64
import hashlib
import hmac
import os
import time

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


def create_user(username, password, role="user"):
    normalized_username = normalize_username(username)

    if not normalized_username:
        raise ValueError("Username cannot be empty")

    if user_exists(normalized_username):
        return False

    db.write_rows("users", [{
        "username": normalized_username,
        "password_hash": hash_password(password),
        "role": role,
    }], mode="ignore")
    return True


def set_user_password(username, password):
    """New password; every login token issued before this moment stops working."""
    db.write_rows("users", [{
        "username": normalize_username(username),
        "password_hash": hash_password(password),
        "tokens_valid_after": int(time.time()),
    }])


def is_admin(username):
    record = get_user_record(username)
    return bool(record and record.get("role") == "admin")


def set_role(username, role):
    db.write_rows("users", [{"username": normalize_username(username), "role": role}])


def validate_user_password(username, password):
    record = get_user_record(username)

    if not record:
        return False

    return verify_password(password, record.get("password_hash"))
