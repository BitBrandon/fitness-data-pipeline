"""Meal log API: entries per day, daily totals, food search (Open Food Facts) and photo analysis."""

from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel

from src.api import claude_vision, groq_vision
from src.nutrition import ideas as nutrition_ideas
from src.api_server.deps import get_current_user
from src.nutrition import foods, generic, service
from src.nutrition.service import MEALS, NutritionError
from src.storage import nutrition as repo

router = APIRouter(prefix="/nutrition", tags=["nutrition"])


class EntryIn(BaseModel):
    date: str
    meal: str
    name: str
    grams: Optional[float] = None
    kcal: float
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    source: str = "manual"
    code: Optional[str] = None


class MyFoodIn(BaseModel):
    name: str
    grams: Optional[float] = None
    kcal: float
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    code: Optional[str] = None


class LogIn(BaseModel):
    date: str
    meal: str
    multiplier: float = 1


def _run(fn, *args):
    try:
        return fn(*args)
    except NutritionError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/config")
def config(username: str = Depends(get_current_user)):
    """What the app can offer: meals and whether photo analysis is set up."""
    return {"meals": MEALS, "photo_analysis": _vision() is not None, "today": service.today()}


@router.get("/day")
def get_day(date: Optional[str] = None, username: str = Depends(get_current_user)):
    try:
        return service.day(username, date or service.today())
    except NutritionError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/summary")
def get_summary(days: int = Query(30, ge=1, le=365), username: str = Depends(get_current_user)):
    return service.summary(username, days)


@router.put("/entries/{entry_id}")
def save_entry(entry_id: str, body: EntryIn, username: str = Depends(get_current_user)):
    try:
        return {"entry_id": service.save_entry(username, {**body.model_dump(), "entry_id": entry_id})}
    except NutritionError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.delete("/entries/{entry_id}")
def delete_entry(entry_id: str, username: str = Depends(get_current_user)):
    if not repo.delete_entry(username, entry_id):
        raise HTTPException(status_code=404, detail="No encontrado.")
    return {"deleted": entry_id}


@router.get("/foods")
def search_foods(q: str = Query(..., min_length=2, max_length=80), username: str = Depends(get_current_user)):
    """Common foods first (huevo frito, arroz cocido...), then packaged products from Open Food Facts.
    If Open Food Facts is down, the common foods still answer."""
    common = generic.search(q)
    try:
        return common + foods.search(q)
    except foods.FoodsUnavailable:
        if common:
            return common
        raise HTTPException(status_code=502, detail="Open Food Facts no responde ahora mismo.")


@router.get("/foods/barcode/{code}")
def food_by_barcode(code: str, anything: bool = False, username: str = Depends(get_current_user)):
    if not code.isdigit() or not 6 <= len(code) <= 14:
        raise HTTPException(status_code=400, detail="Código de barras no válido.")
    try:
        product = foods.by_barcode(code, anything=anything)
    except foods.FoodsUnavailable:
        raise HTTPException(status_code=502, detail="Open Food Facts no responde ahora mismo.")
    if product is None:
        raise HTTPException(status_code=404, detail="No encuentro ese producto en las bases abiertas (Open Food/Pet/Beauty Facts).")
    return product


@router.get("/ideas")
def ideas(username: str = Depends(get_current_user)):
    """Popular dishes and drinks + the user's most repeated foods."""
    favorites = sorted(service.my_foods(username), key=lambda f: -(f.get("uses") or 0))[:6]
    return {"popular": nutrition_ideas.POPULAR, "favorites": favorites}


class IdeasIn(BaseModel):
    meal: str = "comida"
    kcal_goal: float = 2500


@router.post("/ideas/generate")
def generate_ideas(body: IdeasIn, username: str = Depends(get_current_user)):
    """Ideas for this meal from what is at home and what is left of today's goal."""
    from src.pantry import service as pantry
    from src.storage import finance as households
    totals = service.day(username, service.today())["totals"]
    items = [i for i in pantry.list_items(households.household_of(username)) if i["quantity"] > 0]
    names = [f"{i['name']} ({i['quantity']:g} {i['unit']}" + (f", caduca en {i['days_left']} días" if i.get("days_left") is not None and i["days_left"] <= 5 else "") + ")" for i in items]
    try:
        ideas_ = nutrition_ideas.suggest(names, body.meal, body.kcal_goal - totals["kcal"], max(0, 130 - totals["protein_g"]))  # 130 g: soft reference, not a stored goal
    except Exception:
        raise HTTPException(status_code=502, detail="El asistente no ha podido pensar ideas ahora mismo.")
    if not ideas_:
        raise HTTPException(status_code=502, detail="No he conseguido ideas esta vez; prueba otra vez.")
    return {"ideas": ideas_, "pantry_items": len(items)}


def _vision():
    """Claude when it has a key (best with portions), otherwise Groq's free vision model."""
    if claude_vision.available():
        return claude_vision
    return groq_vision if groq_vision.available() else None


@router.post("/analyze")
async def analyze_photo(photo: UploadFile = File(...), hint: str = Form(""),
                        username: str = Depends(get_current_user)):
    """Estimate the foods in a meal photo. Nothing is saved: the app shows the result to review."""
    vision = _vision()
    if vision is None:
        raise HTTPException(status_code=503, detail="El análisis de fotos necesita la clave de Claude (ANTHROPIC_API_KEY) o la de Groq (GROQ_API_KEY).")
    image = await photo.read(claude_vision.MAX_BYTES + 1)
    try:
        estimate = vision.analyze_meal_photo(image, photo.content_type or "", hint)
    except claude_vision.VisionError as e:
        raise HTTPException(status_code=400 if "Formato" in str(e) or "pesa" in str(e) else 502, detail=str(e))
    return estimate.model_dump()


# ── Saved dishes, recents, repeat ─────────────────────────────────────────────

@router.get("/recent")
def recent(username: str = Depends(get_current_user)):
    return service.recent(username)


@router.get("/my-foods")
def my_foods(username: str = Depends(get_current_user)):
    return service.my_foods(username)


@router.put("/my-foods/{food_id}")
def save_my_food(food_id: str, body: MyFoodIn, username: str = Depends(get_current_user)):
    return {"food_id": _run(service.save_my_food, username, {**body.model_dump(), "food_id": food_id})}


@router.delete("/my-foods/{food_id}")
def delete_my_food(food_id: str, username: str = Depends(get_current_user)):
    if not repo.delete_my_food(username, food_id):
        raise HTTPException(status_code=404, detail="No encontrado.")
    return {"deleted": food_id}


@router.post("/my-foods/{food_id}/log")
def log_my_food(food_id: str, body: LogIn, username: str = Depends(get_current_user)):
    return {"entry_id": _run(service.log_my_food, username, food_id, body.date, body.meal, body.multiplier)}


@router.post("/entries/{entry_id}/repeat")
def repeat_entry(entry_id: str, body: LogIn, username: str = Depends(get_current_user)):
    return {"entry_id": _run(service.repeat_entry, username, entry_id, body.date, body.meal, body.multiplier)}


@router.get("/weekly")
def weekly(username: str = Depends(get_current_user)):
    return service.weekly(username)
