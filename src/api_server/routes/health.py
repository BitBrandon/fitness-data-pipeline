"""Daily health metrics from the watch: HRV, SpO2, respiratory rate."""
from fastapi import APIRouter, Depends
from src.api_server.deps import get_current_user
from src.storage.repositories import get_user_rows

router = APIRouter(prefix="/health-metrics", tags=["health"])


@router.get("")
def get_health_metrics(username: str = Depends(get_current_user)):
    return get_user_rows("daily_health", username)
