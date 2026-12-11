"""Common foods (huevo frito, arroz cocido, manzana...) that Open Food Facts does not have:
it only lists packaged products. Values per 100 g, with the weight of one unit when the food
is counted (1 huevo, 1 rebanada...).

These are typical reference values (from general food composition tables, written by hand,
not downloaded from a database): good for tracking, not exact. Real cooking changes them
(oil used for frying, how much water the rice has absorbed). For packaged food, the label
(or Open Food Facts) is more accurate.
"""

import unicodedata

# name, kcal, protein, carbs, fat (per 100 g), unit label, grams of one unit, extra search words
_FOODS = [
    # Huevos
    ("Huevo frito", 196, 13.6, 0.4, 15.3, "huevo", 50, "huevos fritos"),
    ("Huevo cocido", 155, 12.6, 1.1, 10.6, "huevo", 55, "huevos duros"),
    ("Huevo revuelto", 170, 10.5, 1.5, 13, "huevo", 60, "huevos revueltos"),
    ("Huevo crudo", 143, 12.6, 0.7, 9.5, "huevo", 55, ""),
    ("Clara de huevo", 52, 10.9, 0.7, 0.2, "clara", 33, ""),
    ("Tortilla francesa", 190, 12, 0.8, 15, "tortilla de 2 huevos", 120, "huevo huevos"),
    ("Tortilla de patatas", 190, 6.5, 14, 12, "ración", 150, "tortilla española huevo"),
    # Arroz, pasta, pan, cereales
    ("Arroz blanco cocido", 130, 2.7, 28, 0.3, "ración", 150, ""),
    ("Arroz blanco crudo", 354, 7, 78, 0.6, None, None, ""),
    ("Arroz integral cocido", 123, 2.7, 25.6, 1, "ración", 150, ""),
    ("Pasta cocida", 158, 5.8, 31, 0.9, "ración", 200, "macarrones espaguetis fideos"),
    ("Pasta cruda", 352, 12.5, 72, 1.5, None, None, "macarrones espaguetis fideos"),
    ("Pan blanco", 265, 9, 49, 3.2, "rebanada", 30, "barra pan"),
    ("Pan integral", 250, 9.5, 43, 3.5, "rebanada", 30, ""),
    ("Pan de molde", 270, 8.5, 50, 3.5, "rebanada", 25, "tostada"),
    ("Copos de avena", 372, 13.5, 60, 7, "ración", 40, "avena porridge"),
    ("Muesli", 363, 9.5, 66, 6, "ración", 40, ""),
    ("Cereales de desayuno (tipo cornflakes)", 375, 7, 84, 1, "ración", 30, "corn flakes"),
    ("Galletas María", 440, 7, 75, 12, "galleta", 6, ""),
    ("Tortita de arroz", 387, 8, 82, 3, "tortita", 8, ""),
    ("Croissant", 401, 8, 45, 21, "croissant", 60, "cruasán"),
    ("Magdalena", 421, 6, 52, 21, "magdalena", 35, ""),
    # Patatas
    ("Patata cocida", 86, 1.9, 20, 0.1, "patata", 150, ""),
    ("Patatas fritas (caseras)", 312, 3.4, 41, 15, "ración", 150, "patata frita"),
    ("Patatas fritas de bolsa", 536, 6.5, 53, 33, "bolsa", 40, "snack"),
    ("Boniato cocido", 90, 2, 21, 0.2, "boniato", 150, "batata"),
    # Carne
    ("Pechuga de pollo a la plancha", 165, 31, 0, 3.6, "filete", 150, "pollo"),
    ("Pechuga de pollo cruda", 120, 22.5, 0, 2.6, "filete", 150, "pollo"),
    ("Muslo de pollo asado", 209, 26, 0, 11, "muslo", 120, "pollo"),
    ("Filete de ternera a la plancha", 230, 27, 0, 13, "filete", 150, "carne ternera"),
    ("Carne picada de ternera cruda", 215, 18, 0, 15, None, None, ""),
    ("Lomo de cerdo a la plancha", 200, 27, 0, 10, "filete", 150, "carne cerdo"),
    ("Salchicha", 300, 13, 2, 27, "salchicha", 70, ""),
    ("Hamburguesa de ternera (solo carne)", 239, 26, 0, 15, "hamburguesa", 120, ""),
    ("Jamón serrano", 241, 31, 0, 13, "loncha", 15, ""),
    ("Jamón cocido", 107, 17, 1, 4, "loncha", 20, "york"),
    ("Pechuga de pavo (fiambre)", 105, 17, 2, 3, "loncha", 20, ""),
    ("Chorizo", 455, 24, 2, 38, "rodaja", 8, ""),
    ("Bacon frito", 541, 37, 1.4, 42, "loncha", 8, "beicon"),
    ("Nuggets de pollo", 250, 15, 15, 15, "nugget", 18, ""),
    # Pescado
    ("Salmón a la plancha", 232, 25, 0, 14, "filete", 150, ""),
    ("Atún en lata al natural", 116, 26, 0, 1, "lata", 60, ""),
    ("Atún en lata en aceite (escurrido)", 190, 25, 0, 10, "lata", 60, ""),
    ("Merluza cocinada", 90, 19, 0, 1.5, "filete", 150, ""),
    ("Bacalao cocinado", 105, 23, 0, 0.9, "filete", 150, ""),
    ("Gambas cocidas", 99, 24, 0, 0.3, None, None, "langostinos"),
    ("Sardinas en lata", 208, 25, 0, 11.5, "lata", 90, ""),
    ("Calamares rebozados", 200, 15, 8, 12, "ración", 150, "calamares fritos"),
    # Lácteos
    ("Leche entera", 64, 3.2, 4.7, 3.6, "vaso", 250, ""),
    ("Leche semidesnatada", 46, 3.3, 4.8, 1.6, "vaso", 250, ""),
    ("Leche desnatada", 34, 3.4, 4.9, 0.1, "vaso", 250, ""),
    ("Yogur natural", 61, 3.5, 4.7, 3.3, "yogur", 125, ""),
    ("Yogur natural desnatado", 40, 4.3, 5.5, 0.2, "yogur", 125, ""),
    ("Yogur griego natural", 97, 8.5, 4, 5, "yogur", 125, ""),
    ("Queso fresco batido 0%", 47, 8, 4, 0.2, "ración", 125, ""),
    ("Queso fresco (tipo Burgos)", 173, 11, 3, 13, "ración", 80, ""),
    ("Queso curado", 400, 25, 0.5, 33, "ración", 30, ""),
    ("Queso semicurado", 370, 25, 0.5, 30, "ración", 30, ""),
    ("Queso mozzarella", 280, 22, 2, 20, "bola", 125, ""),
    ("Mantequilla", 740, 0.7, 0.6, 82, "porción", 10, ""),
    # Fruta
    ("Manzana", 52, 0.3, 14, 0.2, "manzana", 170, ""),
    ("Plátano", 89, 1.1, 23, 0.3, "plátano", 120, "banana"),
    ("Naranja", 47, 0.9, 11.8, 0.1, "naranja", 150, ""),
    ("Mandarina", 53, 0.8, 13.3, 0.3, "mandarina", 80, ""),
    ("Pera", 57, 0.4, 15, 0.1, "pera", 170, ""),
    ("Uvas", 69, 0.7, 18, 0.2, "ración", 150, ""),
    ("Fresas", 32, 0.7, 7.7, 0.3, "ración", 150, "fresón"),
    ("Cerezas", 63, 1.1, 16, 0.2, "ración", 100, ""),
    ("Melón", 34, 0.8, 8.2, 0.2, "rodaja", 200, ""),
    ("Sandía", 30, 0.6, 7.6, 0.2, "rodaja", 250, ""),
    ("Kiwi", 61, 1.1, 14.7, 0.5, "kiwi", 75, ""),
    ("Piña", 50, 0.5, 13.1, 0.1, "rodaja", 80, ""),
    ("Melocotón", 39, 0.9, 9.5, 0.3, "melocotón", 150, ""),
    ("Aguacate", 160, 2, 8.5, 14.7, "aguacate", 150, ""),
    ("Dátiles", 282, 2.5, 75, 0.4, "dátil", 8, ""),
    # Verdura
    ("Ensalada verde (sin aliño)", 17, 1.2, 3, 0.2, "plato", 150, "lechuga"),
    ("Lechuga", 15, 1.4, 2.9, 0.2, None, None, ""),
    ("Tomate", 18, 0.9, 3.9, 0.2, "tomate", 120, ""),
    ("Pepino", 15, 0.7, 3.6, 0.1, "pepino", 200, ""),
    ("Zanahoria", 41, 0.9, 9.6, 0.2, "zanahoria", 70, ""),
    ("Cebolla", 40, 1.1, 9.3, 0.1, "cebolla", 110, ""),
    ("Pimiento rojo", 31, 1, 6, 0.3, "pimiento", 150, ""),
    ("Brócoli cocido", 35, 2.4, 7.2, 0.4, "ración", 150, "brécol"),
    ("Espinacas", 23, 2.9, 3.6, 0.4, "ración", 150, ""),
    ("Calabacín", 17, 1.2, 3.1, 0.3, "calabacín", 200, ""),
    ("Berenjena", 25, 1, 5.9, 0.2, "berenjena", 250, ""),
    ("Champiñones", 22, 3.1, 3.3, 0.3, "ración", 100, "setas"),
    ("Judías verdes", 31, 1.8, 7, 0.2, "ración", 150, ""),
    ("Coliflor", 25, 1.9, 5, 0.3, "ración", 150, ""),
    ("Maíz dulce (lata)", 81, 2.5, 18, 1.2, "lata", 120, ""),
    ("Gazpacho", 41, 0.8, 4, 2.5, "vaso", 250, ""),
    # Legumbres
    ("Lentejas cocidas", 116, 9, 20, 0.4, "ración", 200, ""),
    ("Garbanzos cocidos", 164, 8.9, 27, 2.6, "ración", 200, ""),
    ("Alubias cocidas", 127, 8.7, 23, 0.5, "ración", 200, "judías"),
    ("Hummus", 177, 8, 14, 10, "cucharada", 15, ""),
    ("Tofu", 76, 8, 1.9, 4.8, "ración", 100, ""),
    # Frutos secos, grasas, dulces
    ("Almendras", 579, 21, 22, 50, "puñado", 30, "frutos secos"),
    ("Nueces", 654, 15, 14, 65, "puñado", 30, "frutos secos"),
    ("Cacahuetes", 567, 26, 16, 49, "puñado", 30, "frutos secos"),
    ("Pistachos", 560, 20, 28, 45, "puñado", 30, "frutos secos"),
    ("Avellanas", 628, 15, 17, 61, "puñado", 30, "frutos secos"),
    ("Crema de cacahuete", 588, 25, 20, 50, "cucharada", 16, "mantequilla de cacahuete"),
    ("Aceite de oliva", 884, 0, 0, 100, "cucharada", 10, ""),
    ("Azúcar", 387, 0, 100, 0, "cucharadita", 5, ""),
    ("Miel", 304, 0.3, 82, 0, "cucharada", 20, ""),
    ("Mermelada", 250, 0.4, 62, 0.1, "cucharada", 20, ""),
    ("Crema de cacao (tipo Nutella)", 539, 6, 58, 31, "cucharada", 15, "nutella"),
    ("Chocolate negro", 598, 7.8, 46, 43, "onza", 10, ""),
    ("Chocolate con leche", 535, 7.7, 59, 30, "onza", 10, ""),
    ("Helado de vainilla", 207, 3.5, 24, 11, "bola", 60, ""),
    # Bebidas
    ("Zumo de naranja", 45, 0.7, 10.4, 0.2, "vaso", 200, ""),
    ("Refresco de cola", 42, 0, 10.6, 0, "lata", 330, "coca-cola"),
    ("Refresco de cola zero", 0, 0, 0, 0, "lata", 330, "coca-cola zero"),
    ("Cerveza", 43, 0.5, 3.6, 0, "caña", 200, ""),
    ("Vino tinto", 85, 0.1, 2.6, 0, "copa", 150, ""),
    ("Café solo", 2, 0.1, 0, 0, "taza", 50, ""),
    ("Café con leche", 33, 1.7, 2.5, 1.5, "taza", 200, ""),
    ("Bebida de avena", 43, 1, 6.5, 1.5, "vaso", 250, ""),
    ("Bebida de soja", 39, 3.3, 2.5, 1.8, "vaso", 250, ""),
    # Platos
    ("Pizza margarita", 266, 11, 33, 10, "porción", 125, ""),
    ("Hamburguesa con pan", 247, 13, 24, 11, "hamburguesa", 180, ""),
    ("Croquetas", 251, 7, 22, 15, "croqueta", 30, ""),
    ("Lasaña", 147, 8, 13, 7, "ración", 300, ""),
    ("Macarrones con tomate", 138, 4.5, 24, 2.7, "ración", 250, ""),
    ("Paella", 148, 6, 22, 4, "ración", 300, ""),
    # Platos de cuchara y guisos (valores medios de plato casero; pesa el plato y pon los gramos)
    ("Lentejas con chorizo", 135, 8, 15, 5, "plato", 350, "lentejas guiso legumbres"),
    ("Cocido madrileño (plato)", 120, 8, 10, 5, "plato", 400, "garbanzos cocido"),
    ("Fabada asturiana", 150, 8.5, 11, 8, "plato", 350, "fabes alubias"),
    ("Garbanzos con espinacas", 110, 6, 13, 3.5, "plato", 350, ""),
    ("Potaje de garbanzos", 105, 6, 14, 2.5, "plato", 350, "legumbres"),
    ("Guiso de carne con patatas", 105, 8, 9, 4.5, "plato", 400, "estofado"),
    ("Pollo con arroz", 135, 10, 15, 3.5, "plato", 350, ""),
    ("Arroz a la cubana", 150, 5, 20, 5, "plato", 350, "huevo tomate plátano"),
    ("Espaguetis a la boloñesa", 150, 7.5, 18, 5, "plato", 350, "pasta carne tomate"),
    ("Sopa de pollo con fideos", 40, 3, 4.5, 1, "plato", 350, ""),
    ("Crema de verduras", 45, 1.3, 6, 1.8, "plato", 300, "puré calabacín"),
    ("Lomo embuchado", 380, 48, 1, 20, "loncha", 6, "lomo curado embutido fiambre"),
    ("Sándwich mixto", 268, 12, 28, 12, "sándwich", 150, ""),
]


def pluralize(label):
    """'huevo' → 'huevos', 'ración' → 'raciones', 'yogur' → 'yogures' (first word only)."""
    first, _, rest = label.partition(" ")
    if first.endswith("ón"):
        first = first[:-2] + "ones"
    elif first.endswith("ch") or first[-1] in "rldj":
        first += "es"
    elif first.endswith("z"):
        first = first[:-1] + "ces"
    else:
        first += "s"
    return f"{first} {rest}".strip()


def _fold(text):
    return unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()


def _stems(word):
    """'huevos' also matches 'huevo' and 'limones' matches 'limon'."""
    return {word, word[:-1], word[:-2]} if len(word) > 3 and word.endswith("s") else {word}


GENERIC = [
    {
        "code": None, "name": name, "brand": None, "generic": True,
        "kcal_100g": kcal, "protein_100g": p, "carbs_100g": c, "fat_100g": f,
        "serving_size": None, "image_url": None,
        "unit": {"label": unit, "plural": pluralize(unit), "grams": grams} if unit else None,
        "_text": _fold(f"{name} {aliases}"),
    }
    for name, kcal, p, c, f, unit, grams, aliases in _FOODS
]


def search(query, limit=12):
    """Generic foods matching every word of the query (plurals and accents ignored)."""
    words = [w for w in _fold(query).split() if w]
    if not words:
        return []
    hits = [g for g in GENERIC if all(any(s in g["_text"] for s in _stems(w)) for w in words)]
    first = _fold(query).split()[0]
    hits.sort(key=lambda g: (not _fold(g["name"]).startswith(first[:4]), len(g["name"])))
    return [{k: v for k, v in g.items() if k != "_text"} for g in hits[:limit]]
