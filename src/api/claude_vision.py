"""Meal photo → foods with estimated grams, calories and macros (Claude, vision).

Needs ANTHROPIC_API_KEY in .env (Claude Console account with prepaid credits).
Without it, `available()` is False and the app hides the photo option.
"""

import base64
import os

import anthropic
from pydantic import BaseModel, Field

MODEL = "claude-opus-5-5"
MEDIA_TYPES = ("image/jpeg", "image/png", "image/webp", "image/gif")
MAX_BYTES = 5 * 1024 * 1024  # API limit per image

SYSTEM = (
    "Eres un nutricionista que estima lo que hay en la foto de una comida. "
    "Identifica cada alimento visible, estima su peso en gramos por el tamaño del plato, los cubiertos "
    "y lo que se vea alrededor, y calcula calorías, proteína, hidratos y grasa con valores de referencia "
    "habituales. Cuenta aceite, salsas y bebidas si se ven. Nombres en español, cortos y concretos "
    "(\"Arroz blanco cocido\", no \"Carbohidrato\"). Si la foto no es comida, no devuelvas alimentos y "
    "explícalo en las notas. En las notas, en una o dos frases, di qué has supuesto y dónde dudas."
)


class FoodItem(BaseModel):
    name: str = Field(description="Nombre del alimento en español")
    grams: float = Field(description="Peso estimado de la ración en gramos")
    kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float


class MealEstimate(BaseModel):
    items: list[FoodItem]
    notes: str = Field(description="Suposiciones y dudas, en español, una o dos frases")


class VisionError(Exception):
    """The photo could not be analysed; message in Spanish for the user."""


def available() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def analyze_meal_photo(image: bytes, media_type: str, hint: str = "") -> MealEstimate:
    if media_type not in MEDIA_TYPES:
        raise VisionError("Formato de imagen no admitido (usa JPG, PNG o WEBP).")
    if len(image) > MAX_BYTES:
        raise VisionError("La foto pesa demasiado (máximo 5 MB).")
    client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY
    content = [
        {"type": "image", "source": {"type": "base64", "media_type": media_type,
                                     "data": base64.standard_b64encode(image).decode("ascii")}},
        {"type": "text", "text": "Estima los alimentos de esta comida." + (f" Contexto: {hint.strip()[:300]}" if hint.strip() else "")},
    ]
    try:
        response = client.beta.messages.parse(
            model=MODEL,
            max_tokens=16000,
            system=SYSTEM,
            messages=[{"role": "user", "content": content}],
            output_format=MealEstimate,
            output_config={"effort": "medium"},
            # If a safety classifier declines, the API retries on a fallback model in the same call
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.AuthenticationError as e:
        raise VisionError("La clave de Claude no es válida.") from e
    except anthropic.RateLimitError as e:
        raise VisionError("Demasiadas peticiones a Claude; prueba en un momento.") from e
    except anthropic.APIStatusError as e:
        if e.status_code == 402 or "credit" in str(e).lower():
            raise VisionError("No quedan créditos en la cuenta de Claude.") from e
        raise VisionError("Claude no pudo analizar la foto.") from e
    except anthropic.APIConnectionError as e:
        raise VisionError("No hay conexión con Claude.") from e
    if response.stop_reason == "refusal" or response.parsed_output is None:
        raise VisionError("Claude no ha podido analizar esta foto.")
    return response.parsed_output
