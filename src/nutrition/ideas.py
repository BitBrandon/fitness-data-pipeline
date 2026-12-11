"""Meal ideas: a curated list of popular dishes and drinks, and suggestions made from what is at
home and what is missing today (Groq). Values are typical averages, not exact: good for tracking.
"""

import json
import re

from src.api.llm_client import chat

# name, category, grams, kcal, protein, carbs, fat   (category = where the app shows it)
_POPULAR = [
    ("Tostada con aguacate y huevo", "Desayunos", 200, 380, 14, 30, 23),
    ("Porridge de avena con plátano", "Desayunos", 300, 350, 12, 58, 8),
    ("Yogur griego con frutos rojos y nueces", "Desayunos", 250, 260, 20, 16, 13),
    ("Tostada de jamón serrano y tomate", "Desayunos", 150, 290, 15, 34, 10),
    ("Tortilla de 3 huevos con pan", "Desayunos", 230, 470, 26, 30, 27),
    ("Tortitas de avena y claras", "Desayunos", 220, 310, 24, 38, 6),
    ("Bowl de pollo, arroz y verduras", "Comidas", 400, 520, 42, 55, 12),
    ("Ensalada de atún con huevo", "Comidas", 350, 380, 32, 12, 22),
    ("Pasta con atún y tomate", "Comidas", 350, 580, 30, 85, 12),
    ("Salmón al horno con patata", "Comidas", 400, 600, 38, 40, 30),
    ("Wrap de pollo y verduras", "Comidas", 250, 430, 30, 42, 15),
    ("Lentejas con verduras", "Comidas", 350, 380, 22, 55, 6),
    ("Pollo al curry con arroz", "Comidas", 400, 560, 38, 60, 16),
    ("Merluza con verduras", "Comidas", 300, 250, 35, 10, 8),
    ("Hamburguesa casera con ensalada", "Comidas", 350, 620, 38, 35, 34),
    ("Poke de salmón con arroz", "Comidas", 400, 560, 32, 62, 18),
    ("Batido de proteína con leche", "Snacks y bebidas", 350, 240, 30, 16, 6),
    ("Batido de plátano y avena", "Snacks y bebidas", 350, 280, 12, 48, 5),
    ("Manzana con crema de cacahuete", "Snacks y bebidas", 180, 230, 6, 28, 12),
    ("Hummus con zanahoria", "Snacks y bebidas", 150, 200, 7, 20, 10),
    ("Puñado de frutos secos", "Snacks y bebidas", 30, 190, 6, 5, 16),
    ("Yogur proteico", "Snacks y bebidas", 200, 120, 20, 8, 1),
    ("Café con leche", "Snacks y bebidas", 200, 70, 4, 6, 3),
    ("Kéfir natural", "Snacks y bebidas", 200, 90, 7, 8, 4),
    ("Smoothie de frutas", "Snacks y bebidas", 300, 160, 2, 36, 1),
]

POPULAR = [{"name": n, "category": c, "grams": g, "kcal": k, "protein_g": p, "carbs_g": h, "fat_g": f}
           for n, c, g, k, p, h, f in _POPULAR]

SYSTEM = (
    "Eres un cocinero y nutricionista práctico. Propones platos sencillos, de menos de 25 minutos, con lo "
    "que hay en casa, ajustados a lo que le falta a la persona hoy. Español de España, sin florituras."
)


def _parse(text):
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        return []
    try:
        ideas = json.loads(match.group(0)).get("ideas", [])
    except ValueError:
        return []
    out = []
    for i in ideas[:6]:
        try:
            out.append({"name": str(i["name"])[:80], "why": str(i.get("why", ""))[:240], "uses": [str(u)[:60] for u in i.get("uses", [])][:8],
                        "grams": float(i["grams"]), "kcal": round(float(i["kcal"])), "protein_g": round(float(i["protein_g"]), 1),
                        "carbs_g": round(float(i["carbs_g"]), 1), "fat_g": round(float(i["fat_g"]), 1)})
        except (KeyError, TypeError, ValueError):
            continue
    return out


def suggest(pantry_names, meal, kcal_left, protein_left):
    """Ideas for this meal from what is at home. pantry_names = ["Huevos (6 ud)", ...]."""
    home = ", ".join(pantry_names[:50]) or "nada apuntado en la despensa"
    prompt = (
        f"Momento del día: {meal}. Le quedan hoy unas {max(int(kcal_left), 0)} kcal y {max(int(protein_left), 0)} g de proteína.\n"
        f"En casa tiene: {home}.\n"
        "Propón 4 platos distintos, usando sobre todo lo que tiene (puede faltar algo básico como aceite o sal). "
        "Responde SOLO con JSON: {\"ideas\": [{\"name\": str, \"why\": \"una frase: qué aporta y cómo se hace\", "
        "\"uses\": [productos de su despensa que usa], \"grams\": number, \"kcal\": number, \"protein_g\": number, "
        "\"carbs_g\": number, \"fat_g\": number}]}. Valores para UNA ración razonable."
    )
    return _parse(chat(SYSTEM, prompt))
