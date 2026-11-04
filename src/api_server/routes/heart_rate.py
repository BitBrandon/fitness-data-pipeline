from fastapi import APIRouter, Depends
from src.api_server.deps import get_current_user
from src.storage.repositories import get_user_rows

router = APIRouter(prefix="/heart-rate", tags=["heart_rate"])


@router.get("")
def get_heart_rate(username: str = Depends(get_current_user)):
    return get_user_rows("heart_rate_daily", username)
