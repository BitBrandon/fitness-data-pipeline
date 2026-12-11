import os
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from jose import jwt
from pydantic import BaseModel

import src.config  # noqa: F401  (loads .env)
from src.api_server import throttle
from src.storage.user_auth import get_user_record, is_admin, set_user_password, validate_user_password

SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "")
if len(SECRET_KEY) < 16 or SECRET_KEY == "change-me-in-production":
    # Refuse to start with a missing or guessable key: anyone could forge login tokens.
    raise RuntimeError(
        "JWT_SECRET_KEY is missing or too short. Generate one with: "
        "python -c \"import secrets; print(secrets.token_urlsafe(48))\""
    )
ALGORITHM = "HS256"
TOKEN_EXPIRE_DAYS = 7

router = APIRouter(prefix="/auth", tags=["auth"])

from fastapi.security import OAuth2PasswordBearer
_oauth2 = OAuth2PasswordBearer(tokenUrl="/auth/login")


def decode_token_dep(token: str = Depends(_oauth2)) -> str:
    return decode_token(token)


class Token(BaseModel):
    access_token: str
    token_type: str


def create_access_token(username: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(days=TOKEN_EXPIRE_DAYS)
    return jwt.encode({"sub": username, "exp": expire, "iat": int(time.time())}, SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> str:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if not username:
            raise ValueError
        record = get_user_record(username)
        if record is None:
            raise ValueError  # the user no longer exists
        # tokens from before the last password change stop working (signs out every other device)
        if int(payload.get("iat", 0)) < int(record.get("tokens_valid_after") or 0):
            raise ValueError
        return username
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido o expirado",
            headers={"WWW-Authenticate": "Bearer"},
        )


def _locked(seconds: int) -> HTTPException:
    minutes = max(1, -(-seconds // 60))
    return HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, headers={"Retry-After": str(seconds)},
                         detail=f"Demasiados intentos fallidos. Prueba de nuevo en {minutes} min.")


@router.post("/login", response_model=Token)
def login(request: Request, form_data: OAuth2PasswordRequestForm = Depends()):
    username = form_data.username.strip().lower()
    ip = throttle.client_ip(request)
    wait = throttle.seconds_locked(username, ip)
    if wait:
        raise _locked(wait)  # while locked we do not even check the password
    if not validate_user_password(form_data.username, form_data.password):
        throttle.record_failure(username, ip)
        wait = throttle.seconds_locked(username, ip)
        if wait:
            raise _locked(wait)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario o contraseña incorrectos",
            headers={"WWW-Authenticate": "Bearer"},
        )
    throttle.record_success(username, ip)
    # Same normalization as the users table, so "Brandon" and "brandon" are one account
    return {"access_token": create_access_token(username), "token_type": "bearer"}


@router.get("/me")
def me(username: str = Depends(decode_token_dep)):
    return {"username": username, "role": "admin" if is_admin(username) else "user"}


class PasswordChange(BaseModel):
    current_password: str
    new_password: str


MIN_PASSWORD = 10


@router.post("/password", response_model=Token)
def change_password(body: PasswordChange, request: Request, username: str = Depends(decode_token_dep)):
    """Change your own password. Needs the current one; other devices are signed out."""
    key_user, ip = f"pw:{username}", throttle.client_ip(request)
    wait = throttle.seconds_locked(key_user, ip)
    if wait:
        raise _locked(wait)
    if not validate_user_password(username, body.current_password):
        throttle.record_failure(key_user, ip)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="La contraseña actual no es correcta.")
    if len(body.new_password) < MIN_PASSWORD:
        raise HTTPException(status_code=400, detail=f"La contraseña nueva debe tener al menos {MIN_PASSWORD} caracteres.")
    if body.new_password == body.current_password or body.new_password.lower() == username:
        raise HTTPException(status_code=400, detail="Elige una contraseña distinta de la actual y del usuario.")
    throttle.record_success(key_user, ip)
    set_user_password(username, body.new_password)
    return {"access_token": create_access_token(username), "token_type": "bearer"}
