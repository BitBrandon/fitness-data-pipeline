"""Shopping list + pantry API (shared by the household, like Monster Finanzas)."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.api_server.deps import get_current_user
from src.nutrition.service import NutritionError
from src.pantry import service
from src.pantry.service import PantryError
from src.storage import finance as households
from src.storage import pantry as repo

router = APIRouter(prefix="/pantry", tags=["pantry"])


def household(username: str = Depends(get_current_user)) -> tuple[str, str]:
    return households.household_of(username), username


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except (PantryError, NutritionError) as e:
        raise HTTPException(status_code=400, detail=str(e))


class ItemIn(BaseModel):
    name: str
    category: str = "Otros"
    unit: str = "ud"
    quantity: float = 0
    min_quantity: Optional[float] = None
    on_list: bool = False
    to_buy: Optional[float] = None
    grams_per_unit: Optional[float] = None
    kcal_per_unit: Optional[float] = None
    protein_per_unit: Optional[float] = None
    carbs_per_unit: Optional[float] = None
    fat_per_unit: Optional[float] = None
    code: Optional[str] = None
    price: Optional[float] = None


class AdjustIn(BaseModel):
    delta: float


class ListIn(BaseModel):
    on_list: bool
    to_buy: Optional[float] = None


class CheckIn(BaseModel):
    checked: bool


class ConsumeIn(BaseModel):
    amount: float = 1
    date: str
    meal: str
    kcal: Optional[float] = None  # only when the product has no calories per unit


@router.get("/items")
def items(h=Depends(household)):
    return {"items": service.list_items(h[0]), "units": service.UNITS, "categories": service.CATEGORIES}


@router.put("/items/{item_id}")
def save_item(item_id: str, body: ItemIn, h=Depends(household)):
    return {"item_id": _run(service.save_item, h[0], {**body.model_dump(), "item_id": item_id})}


@router.delete("/items/{item_id}")
def delete_item(item_id: str, h=Depends(household)):
    if not repo.delete(h[0], item_id):
        raise HTTPException(status_code=404, detail="Producto no encontrado.")
    return {"deleted": item_id}


@router.post("/items/{item_id}/adjust")
def adjust(item_id: str, body: AdjustIn, h=Depends(household)):
    return _run(service.adjust, h[0], item_id, body.delta)


@router.post("/items/{item_id}/list")
def set_list(item_id: str, body: ListIn, h=Depends(household)):
    return _run(service.set_list, h[0], item_id, body.on_list, body.to_buy)


@router.post("/items/{item_id}/check")
def set_checked(item_id: str, body: CheckIn, h=Depends(household)):
    return _run(service.set_checked, h[0], item_id, body.checked)


class FinishIn(BaseModel):
    prices: dict[str, float] = {}      # item_id -> price per unit
    account_id: Optional[str] = None   # set to also write the spending in Finanzas


@router.post("/finish")
def finish(body: Optional[FinishIn] = None, h=Depends(household)):
    body = body or FinishIn()
    return _run(service.finish_shopping, h[0], h[1], body.prices, body.account_id)


class ExpenseLine(BaseModel):
    item_id: str
    amount: float  # total paid for this product


class ExpenseIn(BaseModel):
    lines: list[ExpenseLine]
    account_id: str
    date: Optional[str] = None


@router.post("/expense")
def expense(body: ExpenseIn, h=Depends(household)):
    """Spending on things already bought (e.g. scanned at home) → Finanzas."""
    return {"expenses": _run(service.record_expense, h[0], h[1], [l.model_dump() for l in body.lines], body.account_id, body.date)}


@router.post("/items/{item_id}/consume")
def consume(item_id: str, body: ConsumeIn, h=Depends(household)):
    """Eat it: logs the food in the meal log (Monster Fit) and takes it out of the pantry."""
    return _run(service.consume, h[0], h[1], item_id, body.amount, body.date, body.meal, body.kcal)
