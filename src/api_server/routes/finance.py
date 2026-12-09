"""Monster Finanzas API. Everything is scoped to the user's household (shared with the partner)."""

from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from src.api_server.deps import get_current_user
from src.finance import importer, service
from src.finance.service import FinanceError
from src.storage import finance as repo

router = APIRouter(prefix="/finance", tags=["finance"])


def household(username: str = Depends(get_current_user)) -> tuple[str, str]:
    return service.household(username), username


def _run(fn, *args):
    try:
        return fn(*args)
    except FinanceError as e:
        raise HTTPException(status_code=400, detail=str(e))


class AccountIn(BaseModel):
    name: str
    kind: str = "corriente"
    owner: Optional[str] = None
    initial_balance: float = 0
    position: int = 0
    archived: bool = False


class CategoryIn(BaseModel):
    name: str
    kind: str = "gasto"
    icon: Optional[str] = None
    budget_monthly: Optional[float] = None
    position: int = 99


class MovementIn(BaseModel):
    account_id: str
    date: str
    amount: float
    concept: str
    category_id: Optional[str] = None
    paid_by: Optional[str] = None
    note: Optional[str] = None


class SubscriptionIn(BaseModel):
    name: str
    amount: float
    period: str = "mensual"
    next_date: str
    account_id: Optional[str] = None
    category_id: Optional[str] = None
    active: bool = True


class GoalIn(BaseModel):
    name: str
    target: float
    saved: float = 0
    deadline: Optional[str] = None
    position: int = 0


class ImportIn(BaseModel):
    account_id: str
    mapping: dict[str, Optional[int]]
    rows: list[list[str]] = Field(default_factory=list)


@router.get("/dashboard")
def dashboard(h=Depends(household)):
    return service.dashboard(h[0])


@router.get("/setup")
def setup(h=Depends(household)):
    """Accounts, categories and members: what the forms need."""
    return {"accounts": service.accounts(h[0]), "categories": service.categories(h[0]),
            "members": repo.members(h[0]), "me": h[1],
            "account_kinds": service.ACCOUNT_KINDS, "periods": list(service.PERIODS)}


# ── Accounts / categories ─────────────────────────────────────────────────────

@router.put("/accounts/{account_id}")
def save_account(account_id: str, body: AccountIn, h=Depends(household)):
    return {"account_id": _run(service.save_account, h[0], {**body.model_dump(), "account_id": account_id})}


@router.delete("/accounts/{account_id}")
def delete_account(account_id: str, h=Depends(household)):
    if repo.count_where("fin_movements", h[0], "account_id", account_id):
        raise HTTPException(status_code=400, detail="La cuenta tiene movimientos: archívala en vez de borrarla.")
    if not repo.delete_row("fin_accounts", h[0], account_id):
        raise HTTPException(status_code=404, detail="Cuenta no encontrada.")
    return {"deleted": account_id}


@router.put("/categories/{category_id}")
def save_category(category_id: str, body: CategoryIn, h=Depends(household)):
    return {"category_id": _run(service.save_category, h[0], {**body.model_dump(), "category_id": category_id})}


@router.delete("/categories/{category_id}")
def delete_category(category_id: str, h=Depends(household)):
    if repo.count_where("fin_movements", h[0], "category_id", category_id):
        raise HTTPException(status_code=400, detail="Hay movimientos en esta categoría: cámbialos antes de borrarla.")
    if not repo.delete_row("fin_categories", h[0], category_id):
        raise HTTPException(status_code=404, detail="Categoría no encontrada.")
    return {"deleted": category_id}


# ── Movements ─────────────────────────────────────────────────────────────────

@router.get("/movements")
def list_movements(start: Optional[str] = None, end: Optional[str] = None, account_id: Optional[str] = None,
                   category_id: Optional[str] = None, limit: int = Query(200, ge=1, le=2000),
                   offset: int = Query(0, ge=0), h=Depends(household)):
    return repo.movements(h[0], start, end, account_id, category_id, limit, offset)


@router.put("/movements/{movement_id}")
def save_movement(movement_id: str, body: MovementIn, h=Depends(household)):
    return {"movement_id": _run(service.save_movement, h[0], h[1], {**body.model_dump(), "movement_id": movement_id})}


@router.delete("/movements/{movement_id}")
def delete_movement(movement_id: str, h=Depends(household)):
    if not repo.delete_row("fin_movements", h[0], movement_id):
        raise HTTPException(status_code=404, detail="Movimiento no encontrado.")
    return {"deleted": movement_id}


# ── Subscriptions / goals ─────────────────────────────────────────────────────

@router.get("/subscriptions")
def list_subscriptions(h=Depends(household)):
    return service.subscriptions(h[0])


@router.put("/subscriptions/{sub_id}")
def save_subscription(sub_id: str, body: SubscriptionIn, h=Depends(household)):
    return {"sub_id": _run(service.save_subscription, h[0], {**body.model_dump(), "sub_id": sub_id})}


@router.delete("/subscriptions/{sub_id}")
def delete_subscription(sub_id: str, h=Depends(household)):
    if not repo.delete_row("fin_subscriptions", h[0], sub_id):
        raise HTTPException(status_code=404, detail="Suscripción no encontrada.")
    return {"deleted": sub_id}


@router.get("/goals")
def list_goals(h=Depends(household)):
    return repo.list_rows("fin_goals", h[0], "position, name")


@router.put("/goals/{goal_id}")
def save_goal(goal_id: str, body: GoalIn, h=Depends(household)):
    return {"goal_id": _run(service.save_goal, h[0], {**body.model_dump(), "goal_id": goal_id})}


@router.delete("/goals/{goal_id}")
def delete_goal(goal_id: str, h=Depends(household)):
    if not repo.delete_row("fin_goals", h[0], goal_id):
        raise HTTPException(status_code=404, detail="Objetivo no encontrado.")
    return {"deleted": goal_id}


# ── Bank statement import ─────────────────────────────────────────────────────

@router.post("/import/preview")
async def import_preview(file: UploadFile = File(...), h=Depends(household)):
    content = await file.read(10 * 1024 * 1024 + 1)
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="El archivo pesa demasiado (máximo 10 MB).")
    try:
        return importer.preview(content, file.filename or "extracto.csv")
    except FinanceError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception:
        raise HTTPException(status_code=400, detail="No se pudo leer el archivo. ¿Es un CSV o un Excel (.xlsx)?")


@router.post("/import/commit")
def import_commit(body: ImportIn, h=Depends(household)):
    return _run(importer.commit, h[0], h[1], body.account_id, body.mapping, body.rows)
