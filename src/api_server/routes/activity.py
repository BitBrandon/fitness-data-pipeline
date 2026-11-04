from fastapi import APIRouter, Depends
from src.api_server.deps import get_current_user
from src.storage.repositories import get_user_rows

router = APIRouter(prefix="/activity", tags=["activity"])


@router.get("")
def get_activity(username: str = Depends(get_current_user)):
    return get_user_rows("daily_activity", username)
