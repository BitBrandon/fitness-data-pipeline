"""Admin panel API: server status and managing who can enter. Only users with the admin role."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.admin import status
from src.api_server import throttle
from src.api_server.deps import get_current_user
from src.storage import db
from src.storage import finance as households
from src.storage import user_auth

router = APIRouter(prefix="/admin", tags=["admin"])
MIN_PASSWORD = 10


def require_admin(username: str = Depends(get_current_user)) -> str:
    if not user_auth.is_admin(username):
        raise HTTPException(status_code=403, detail="Solo el administrador puede hacer esto.")
    return username


class NewUser(BaseModel):
    username: str
    password: str
    share_household: bool = False  # True = she sees ALL the admin's accounts; a joint account will come separately


class NewPassword(BaseModel):
    new_password: str


def _check_password(p: str):
    if len(p) < MIN_PASSWORD:
        raise HTTPException(status_code=400, detail=f"La contraseña debe tener al menos {MIN_PASSWORD} caracteres.")


@router.get("/status")
def server_status(refresh: bool = False, admin: str = Depends(require_admin)):
    return status.collect(force=refresh)


@router.get("/users")
def users(admin: str = Depends(require_admin)):
    return [{"username": u["username"], "role": u.get("role") or "user", "household": households.household_of(u["username"])}
            for u in user_auth.get_users()]


@router.post("/users")
def create_user(body: NewUser, admin: str = Depends(require_admin)):
    name = user_auth.normalize_username(body.username)
    if len(name) < 3 or not name.replace("_", "").replace("-", "").isalnum():
        raise HTTPException(status_code=400, detail="El usuario: 3 o más letras, números, - o _.")
    _check_password(body.password)
    if not user_auth.create_user(name, body.password):
        raise HTTPException(status_code=409, detail="Ese usuario ya existe.")
    if body.share_household:
        households.link(name, households.household_of(admin))
    return {"created": name}


@router.post("/users/{username}/password")
def reset_password(username: str, body: NewPassword, admin: str = Depends(require_admin)):
    name = user_auth.normalize_username(username)
    if not user_auth.user_exists(name):
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    _check_password(body.new_password)
    user_auth.set_user_password(name, body.new_password)   # also signs that user out everywhere
    return {"changed": name}


@router.post("/users/{username}/unlock")
def unlock(username: str, admin: str = Depends(require_admin)):
    name = user_auth.normalize_username(username)
    with db.connect() as conn:
        n = conn.execute("DELETE FROM login_throttle WHERE key LIKE ? OR key LIKE ?", [f"{name}|%", f"pw:{name}|%"]).rowcount
    return {"unlocked": n}
