from fastapi import APIRouter, Depends
from src.api_server.deps import get_current_user
from src.storage.repositories import get_user_rows

router = APIRouter(prefix="/workouts", tags=["workouts"])


@router.get("")
def get_workouts(username: str = Depends(get_current_user)):
    return get_user_rows("workouts", username)


@router.get("/summary")
def get_exercise_summary(username: str = Depends(get_current_user)):
    return get_user_rows("exercise_summary", username)


@router.get("/prs")
def get_prs(username: str = Depends(get_current_user)):
    return get_user_rows("prs", username)


@router.get("/weekly-volume")
def get_weekly_volume(username: str = Depends(get_current_user)):
    return get_user_rows("weekly_volume", username)
