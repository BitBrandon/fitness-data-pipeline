"""Supermarket ticket photo → lines (name, units, total) with Groq's vision model.

The model reads the printed ticket; the app shows the result to review before anything is saved.
Model from GROQ_VISION_MODEL in .env (same as the meal photos).
"""

import base64
import json
import os
import re
from typing import Optional

import requests
from pydantic import BaseModel, Field, ValidationError

from src.api.claude_vision import MAX_BYTES, MEDIA_TYPES, VisionError
from src.api.groq_vision import DEFAULT_MODEL, URL


class ReceiptLine(BaseModel):
    name: str = Field(description="Nombre del producto tal como sale, sin abreviaturas raras si se entiende")
    quantity: Optional[float] = Field(default=1, description="Unidades compradas (1 si es peso o no se ve)")
    total: Optional[float] = Field(default=None, description="Importe de la línea en euros")
    category: Optional[str] = None


class Receipt(BaseModel):
    store: Optional[str] = None
    date: Optional[str] = Field(default=None, description="YYYY-MM-DD")
    total: Optional[float] = Field(default=None, description="Total del ticket en euros")
    items: list[ReceiptLine] = []
    notes: str = ""


def available() -> bool:
    return bool(os.getenv("GROQ_API_KEY"))


def _system(categories):
    return (
        "Lees tickets de supermercado españoles (Mercadona, Lidl, Carrefour, Dia…) en una foto. "
        "Devuelve una línea por producto comprado con su nombre legible en español (expande abreviaturas "
        "evidentes: «LECHE ENT.» → «Leche entera»), las unidades y el importe de la línea. "
        "Si una línea sale como «2 x 1,15» las unidades son 2 y el importe es el total de la línea (2,30). "
        "Productos al peso: unidades 1 e importe de la línea. No incluyas totales, IVA, entregado, cambio "
        "ni datos de la tienda como productos. Pon en «category» la que mejor encaje de esta lista: "
        + ", ".join(categories) + ". "
        "Si no puedes leer algo, déjalo en null y dilo en notes. "
        'Responde SOLO con JSON: {"store": str|null, "date": "YYYY-MM-DD"|null, "total": number|null, '
        '"items": [{"name": str, "quantity": number, "total": number, "category": str}], "notes": str}.'
    )


def read_receipt(image: bytes, media_type: str, categories) -> Receipt:
    if media_type not in MEDIA_TYPES:
        raise VisionError("Formato de imagen no admitido (usa JPG, PNG o WEBP).")
    if len(image) > MAX_BYTES:
        raise VisionError("La foto pesa demasiado (máximo 5 MB).")
    data = base64.standard_b64encode(image).decode("ascii")
    try:
        r = requests.post(URL, timeout=120, headers={"Authorization": f"Bearer {os.getenv('GROQ_API_KEY')}"}, json={
            "model": os.getenv("GROQ_VISION_MODEL", DEFAULT_MODEL), "temperature": 0.1, "max_tokens": 4000,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": _system(categories)},
                {"role": "user", "content": [
                    {"type": "text", "text": "Lee este ticket."},
                    {"type": "image_url", "image_url": {"url": f"data:{media_type};base64,{data}"}}]},
            ]})
    except requests.RequestException as e:
        raise VisionError("No hay conexión con Groq.") from e
    if r.status_code == 401:
        raise VisionError("La clave de Groq no es válida.")
    if r.status_code == 429:
        raise VisionError("Groq pide esperar un poco; prueba en un momento.")
    if not r.ok:
        raise VisionError("Groq no pudo leer el ticket.")
    content = (r.json().get("choices") or [{}])[0].get("message", {}).get("content") or ""
    match = re.search(r"\{.*\}", content, re.S)
    try:
        return Receipt.model_validate(json.loads(match.group(0)))
    except (AttributeError, ValueError, ValidationError) as e:
        raise VisionError("No he podido interpretar el ticket; prueba con otra foto más recta y con buena luz.") from e
