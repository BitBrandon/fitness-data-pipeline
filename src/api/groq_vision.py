"""Meal photo → foods, with Groq's vision model (free tier). Used when there is no Claude key.

Same input and output as claude_vision (a MealEstimate); Claude is more accurate with portions,
so it wins when ANTHROPIC_API_KEY is set. The model comes from GROQ_VISION_MODEL in .env
(Groq retires models now and then: check https://console.groq.com/docs/models).
"""

import base64
import json
import os
import re

import requests
from pydantic import ValidationError

from src.api.claude_vision import MAX_BYTES, MEDIA_TYPES, SYSTEM, MealEstimate, VisionError

DEFAULT_MODEL = "qwen/qwen3.8-27b"
URL = "https://api.groq.com/openai/v1/chat/completions"
FORMAT = (
    'Responde SOLO con JSON: {"items": [{"name": str, "grams": number, "kcal": number, "protein_g": number, '
    '"carbs_g": number, "fat_g": number}], "notes": str}. Sin texto fuera del JSON.'
)


def available() -> bool:
    return bool(os.getenv("GROQ_API_KEY"))


def analyze_meal_photo(image: bytes, media_type: str, hint: str = "") -> MealEstimate:
    if media_type not in MEDIA_TYPES:
        raise VisionError("Formato de imagen no admitido (usa JPG, PNG o WEBP).")
    if len(image) > MAX_BYTES:
        raise VisionError("La foto pesa demasiado (máximo 5 MB).")
    data = base64.standard_b64encode(image).decode("ascii")
    text = "Estima los alimentos de esta comida." + (f" Contexto: {hint.strip()[:300]}" if hint.strip() else "")
    try:
        r = requests.post(URL, timeout=90, headers={"Authorization": f"Bearer {os.getenv('GROQ_API_KEY')}"}, json={
            "model": os.getenv("GROQ_VISION_MODEL", DEFAULT_MODEL), "temperature": 0.2, "max_tokens": 2000,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM + " " + FORMAT},
                {"role": "user", "content": [
                    {"type": "text", "text": text},
                    {"type": "image_url", "image_url": {"url": f"data:{media_type};base64,{data}"}}]},
            ]})
    except requests.RequestException as e:
        raise VisionError("No hay conexión con Groq.") from e
    if r.status_code == 401:
        raise VisionError("La clave de Groq no es válida.")
    if r.status_code == 429:
        raise VisionError("Groq pide esperar un poco; prueba en un momento.")
    if not r.ok:
        raise VisionError("Groq no pudo analizar la foto.")
    content = (r.json().get("choices") or [{}])[0].get("message", {}).get("content") or ""
    match = re.search(r"\{.*\}", content, re.S)  # tolerate text around the JSON
    try:
        return MealEstimate.model_validate(json.loads(match.group(0)))
    except (AttributeError, ValueError, ValidationError) as e:
        raise VisionError("Groq no devolvió una respuesta que pueda leer; prueba otra vez.") from e
