"""Shopping list + pantry API (shared by the household, like Monster Finanzas)."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from fastapi import File, UploadFile

from src.api import receipt_vision
from src.api.claude_vision import VisionError
from src.api_server.deps import get_current_user
from src.nutrition.service import NutritionError
from src.pantry import plan, service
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
    expires: Optional[str] = None   # YYYY-MM-DD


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
    deduct: bool = True           # False: log the meal without taking it out of the pantry
    grams: Optional[float] = None  # eaten by weight (50 g of a 500 g packet): amount is then ignored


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


class TemplateItem(BaseModel):
    item_id: str
    to_buy: float = 1


class TemplateIn(BaseModel):
    name: str
    items: list[TemplateItem]


@router.get("/templates")
def templates(h=Depends(household)):
    return service.list_templates(h[0])


@router.put("/templates/{template_id}")
def save_template(template_id: str, body: TemplateIn, h=Depends(household)):
    return {"template_id": _run(service.save_template, h[0], {"template_id": template_id, "name": body.name,
                                                               "items": [i.model_dump() for i in body.items]})}


@router.delete("/templates/{template_id}")
def delete_template(template_id: str, h=Depends(household)):
    if not repo.delete_template(h[0], template_id):
        raise HTTPException(status_code=404, detail="Lista no encontrada.")
    return {"deleted": template_id}


@router.post("/templates/{template_id}/apply")
def apply_template(template_id: str, h=Depends(household)):
    return _run(service.apply_template, h[0], template_id)


@router.post("/receipt")
async def read_receipt(photo: UploadFile = File(...), h=Depends(household)):
    """Photo of a supermarket ticket → its lines, each matched with a product we already have. Nothing is saved."""
    if not receipt_vision.available():
        raise HTTPException(status_code=503, detail="Leer tickets necesita la clave de Groq (GROQ_API_KEY).")
    image = await photo.read(receipt_vision.MAX_BYTES + 1)
    try:
        receipt = receipt_vision.read_receipt(image, photo.content_type or "", service.CATEGORIES)
    except VisionError as e:
        raise HTTPException(status_code=400 if "Formato" in str(e) or "pesa" in str(e) else 502, detail=str(e))
    matches = service.match_items(h[0], [i.name for i in receipt.items])
    result = receipt.model_dump()
    for line, match in zip(result["items"], matches):
        line["match"] = match
        if line.get("category") not in service.CATEGORIES:
            line["category"] = "Otros"
    return result


class ReceiptLineIn(BaseModel):
    item_id: Optional[str] = None
    name: str
    quantity: float = 1
    total: Optional[float] = None
    category: Optional[str] = None


class ReceiptIn(BaseModel):
    lines: list[ReceiptLineIn]
    account_id: Optional[str] = None
    date: Optional[str] = None


@router.post("/receipt/apply")
def apply_receipt(body: ReceiptIn, h=Depends(household)):
    return _run(service.apply_receipt, h[0], h[1], [l.model_dump() for l in body.lines], body.account_id, body.date)


# ── Weekly menu ───────────────────────────────────────────────────────────────

def _llm(fn, *args, **kwargs):
    """Like _run, but the AI being down is a 502, not a crash."""
    try:
        return _run(fn, *args, **kwargs)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="El asistente no ha podido hacerlo ahora mismo; prueba en un momento.")


class PlanIn(BaseModel):
    start: str
    days: int = 7
    people: int = 1
    kcal_goal: float = 2500
    meals: list[str] = ["desayuno", "cena"]


class SlotIn(BaseModel):
    date: str
    meal: str
    people: int = 1
    kcal_goal: float = 2500


class ShoppingLineIn(BaseModel):
    name: str
    unit: str = "ud"
    category: Optional[str] = None
    item_id: Optional[str] = None
    to_buy: float = 1


@router.get("/plan")
def get_plan(start: str, days: int = 7, h=Depends(household)):
    from datetime import date, timedelta
    end = (date.fromisoformat(start) + timedelta(days=max(1, min(days, 31)) - 1)).isoformat()
    return {"plan": plan.get_plan(h[0], start, end)}


@router.post("/plan/generate")
def generate_plan(body: PlanIn, h=Depends(household)):
    return {"slots": _llm(plan.generate_week, h[0], body.start, max(1, min(body.days, 14)), max(1, min(body.people, 6)), body.kcal_goal, tuple(body.meals))}


@router.post("/plan/slot/regenerate")
def regenerate_slot(body: SlotIn, h=Depends(household)):
    _llm(plan.regenerate_slot, h[0], body.date, body.meal, max(1, min(body.people, 6)), body.kcal_goal)
    return {"ok": True}


@router.delete("/plan/slot")
def delete_slot(date: str, meal: str, h=Depends(household)):
    _run(plan.delete_slot, h[0], date, meal)
    return {"deleted": f"{date}/{meal}"}


@router.get("/plan/shopping")
def plan_shopping(start: str, days: int = 7, h=Depends(household)):
    from datetime import date, timedelta
    end = (date.fromisoformat(start) + timedelta(days=max(1, min(days, 31)) - 1)).isoformat()
    return {"lines": plan.shopping_preview(h[0], start, end)}


@router.post("/plan/shopping/apply")
def apply_plan_shopping(lines: list[ShoppingLineIn], h=Depends(household)):
    return _run(plan.apply_shopping, h[0], [l.model_dump() for l in lines])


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
    return _run(service.consume, h[0], h[1], item_id, body.amount, body.date, body.meal, body.kcal, body.deduct, body.grams)
