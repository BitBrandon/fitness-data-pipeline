"""Notes to myself about the app: ideas and things that are wrong. The developer reads them next session."""

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.api_server.deps import get_current_user
from src.storage import db
from src.storage import user_auth

router = APIRouter(prefix="/feedback", tags=["feedback"])
KINDS = ("idea", "fallo", "otro")


class NoteIn(BaseModel):
    text: str
    kind: str = "idea"


class DoneIn(BaseModel):
    done: bool


def _rows(user, everyone=False):
    sql, params = "SELECT * FROM feedback_notes", []
    if not everyone:
        sql += " WHERE user_id = ?"
        params.append(user)
    with db.connect() as conn:
        return [dict(r) for r in conn.execute(sql + " ORDER BY done, created_at DESC", params)]


@router.get("")
def list_notes(all: bool = False, user: str = Depends(get_current_user)):
    return _rows(user, everyone=all and user_auth.is_admin(user))


@router.post("")
def add_note(body: NoteIn, user: str = Depends(get_current_user)):
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Escribe algo.")
    note_id = f"n_{uuid.uuid4().hex[:12]}"
    db.write_rows("feedback_notes", [{"user_id": user, "note_id": note_id, "created_at": datetime.now().isoformat(timespec="seconds"),
                                      "kind": body.kind if body.kind in KINDS else "idea", "text": text[:1000], "done": 0}])
    return {"note_id": note_id}


@router.post("/{note_id}/done")
def mark_done(note_id: str, body: DoneIn, user: str = Depends(get_current_user)):
    with db.connect() as conn:
        n = conn.execute("UPDATE feedback_notes SET done = ? WHERE user_id = ? AND note_id = ?", [1 if body.done else 0, user, note_id]).rowcount
    if not n:
        raise HTTPException(status_code=404, detail="Nota no encontrada.")
    return {"note_id": note_id, "done": body.done}


@router.delete("/{note_id}")
def delete_note(note_id: str, user: str = Depends(get_current_user)):
    with db.connect() as conn:
        n = conn.execute("DELETE FROM feedback_notes WHERE user_id = ? AND note_id = ?", [user, note_id]).rowcount
    if not n:
        raise HTTPException(status_code=404, detail="Nota no encontrada.")
    return {"deleted": note_id}
