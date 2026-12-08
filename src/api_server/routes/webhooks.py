"""Webhook endpoints for third-party integrations."""
import hmac
import logging
import os

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/webhooks", tags=["webhooks"])
logger = logging.getLogger(__name__)


class HevyWebhookPayload(BaseModel):
    workoutId: str


def resolve_user_from_token(authorization: str | None) -> str | None:
    """Map the Authorization header Hevy sends to a username, or None if it's not valid.

    Accepted values (HEVY_WEBHOOK_SECRET must be set, otherwise nothing is accepted):
      'Bearer <username>:<secret>'  → that username (multi-user)
      'Bearer <secret>'             → HEVY_DEFAULT_USER (single user)
    """
    expected = os.getenv("HEVY_WEBHOOK_SECRET", "")
    if not expected or not authorization:
        return None
    raw = authorization.removeprefix("Bearer ").strip()
    username, _, secret = raw.rpartition(":")
    if not hmac.compare_digest(secret.encode(), expected.encode()):
        return None
    if username:
        return username.strip().lower() or None
    return os.getenv("HEVY_DEFAULT_USER", "").strip().lower() or None


@router.post("/hevy", status_code=200)
async def hevy_webhook(
    payload: HevyWebhookPayload,
    background_tasks: BackgroundTasks,
    authorization: str | None = Header(default=None),
):
    """
    Hevy webhook — fires when a workout is completed.

    Configure in Hevy (Settings → Developer):
      URL:  https://<public-url>/webhooks/hevy
      Auth: Bearer <username>:<HEVY_WEBHOOK_SECRET>   or   Bearer <HEVY_WEBHOOK_SECRET>

    Responds 200 immediately; the sync runs in the background.
    """
    from src.etl.hevy_api_sync import sync_all_hevy
    from src.storage.user_auth import get_user_hevy_api_key, user_exists

    username = resolve_user_from_token(authorization)
    if not username or not user_exists(username):
        raise HTTPException(status_code=401, detail="Invalid or missing Authorization header")

    api_key = get_user_hevy_api_key(username) or os.getenv("HEVY_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=400, detail=f"No Hevy API key for user '{username}'")

    logger.info("[webhook/hevy] workout=%s user=%s → queuing sync", payload.workoutId, username)
    background_tasks.add_task(sync_all_hevy, user_id=username, api_key=api_key)

    return {"status": "ok", "workoutId": payload.workoutId, "user": username}
