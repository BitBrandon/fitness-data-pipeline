from fastapi import APIRouter, Depends
from pydantic import BaseModel
from src.api_server.deps import get_current_user
from src.etl.add_weight import add_weight
from src.storage.repositories import get_user_rows

router = APIRouter(prefix="/weight", tags=["weight"])


class WeightInput(BaseModel):
    weight: float


@router.get("")
def get_weight(username: str = Depends(get_current_user)):
    return get_user_rows("body_weight", username)


@router.post("")
def log_weight(body: WeightInput, username: str = Depends(get_current_user)):
    add_weight(body.weight, username)
    return {"message": f"Peso {body.weight} kg registrado"}
