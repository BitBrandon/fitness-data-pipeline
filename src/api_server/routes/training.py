"""Training log API: exercises, routines (templates) and workout sessions."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from src.api_server.deps import get_current_user
from src.storage import training as repo
from src.training import service
from src.training.catalog import EQUIPMENT, KINDS, MUSCLES
from src.training.service import TrainingError

router = APIRouter(prefix="/training", tags=["training"])


class SetIn(BaseModel):
    set_type: str = "normal"
    weight: Optional[float] = None
    reps: Optional[float] = None
    duration_s: Optional[float] = None
    distance_km: Optional[float] = None


class ExerciseBlockIn(BaseModel):
    exercise_id: str
    rest_s: Optional[float] = None
    sets: list[SetIn] = Field(default_factory=list)


class SessionIn(BaseModel):
    title: str = ""
    routine_id: Optional[str] = None
    started_at: str
    ended_at: Optional[str] = None
    notes: Optional[str] = None
    exercises: list[ExerciseBlockIn] = Field(default_factory=list)


class RoutineIn(BaseModel):
    name: str
    notes: Optional[str] = None
    position: int = 0
    exercises: list[ExerciseBlockIn] = Field(default_factory=list)


class ExerciseIn(BaseModel):
    name: str
    muscle: str
    equipment: str
    kind: str


def _bad_request(error: TrainingError):
    return HTTPException(status_code=400, detail=str(error))


# ── Exercises ─────────────────────────────────────────────────────────────────

@router.get("/exercises")
def list_exercises(username: str = Depends(get_current_user)):
    exercises = sorted(service.exercises(username).values(), key=lambda e: e["name"].lower())
    return {"exercises": exercises, "muscles": MUSCLES, "equipment": EQUIPMENT, "kinds": KINDS}


@router.post("/exercises", status_code=201)
def create_exercise(body: ExerciseIn, username: str = Depends(get_current_user)):
    try:
        return service.create_exercise(username, body.name, body.muscle, body.equipment, body.kind)
    except TrainingError as e:
        raise _bad_request(e)


@router.get("/last")
def last_sets(exercise_ids: str = Query(..., description="Comma-separated exercise ids"),
              username: str = Depends(get_current_user)):
    """What the user did the last time for each exercise ("la última vez")."""
    ids = [i for i in exercise_ids.split(",") if i][:50]
    return repo.last_sets(username, ids)


# ── Routines ──────────────────────────────────────────────────────────────────

@router.get("/routines")
def list_routines(username: str = Depends(get_current_user)):
    return service.routine_list(username)


@router.post("/routines", status_code=201)
def create_routine(body: RoutineIn, username: str = Depends(get_current_user)):
    try:
        return {"routine_id": service.save_routine(username, body.model_dump())}
    except TrainingError as e:
        raise _bad_request(e)


@router.put("/routines/{routine_id}")
def update_routine(routine_id: str, body: RoutineIn, username: str = Depends(get_current_user)):
    try:
        return {"routine_id": service.save_routine(username, body.model_dump(), routine_id)}
    except TrainingError as e:
        raise _bad_request(e)


@router.delete("/routines/{routine_id}")
def delete_routine(routine_id: str, username: str = Depends(get_current_user)):
    if not repo.delete_routine(username, routine_id):
        raise HTTPException(status_code=404, detail="Rutina no encontrada.")
    return {"deleted": routine_id}


# ── Sessions ──────────────────────────────────────────────────────────────────

@router.get("/sessions")
def list_sessions(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0),
                  username: str = Depends(get_current_user)):
    return service.session_list(username, limit, offset)


@router.get("/sessions/{session_id}")
def get_session(session_id: str, username: str = Depends(get_current_user)):
    session = service.session_detail(username, session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Entrenamiento no encontrado.")
    return session


@router.put("/sessions/{session_id}")
def save_session(session_id: str, body: SessionIn, username: str = Depends(get_current_user)):
    """Create or replace a workout. The app generates the id, so retrying after a lost
    connection never creates a duplicate."""
    try:
        return {"session_id": service.save_session(username, {**body.model_dump(), "session_id": session_id})}
    except TrainingError as e:
        raise _bad_request(e)


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str, username: str = Depends(get_current_user)):
    if not service.delete_session(username, session_id):
        raise HTTPException(status_code=404, detail="Entrenamiento no encontrado.")
    return {"deleted": session_id}
