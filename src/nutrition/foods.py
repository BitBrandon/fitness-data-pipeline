"""Open Food Facts: free product database (lots of Spanish supermarket products).

Text search uses the "search-a-licious" service (the old cgi/search.pl answers 503);
barcodes use the v2 product API. Values come per 100 g.
"""

import requests

USER_AGENT = "MonsterFit/1.0 (self-hosted personal app)"  # OFF asks clients to identify themselves
SEARCH_URL = "https://search.openfoodfacts.org/search"
PRODUCT_URL = "https://world.openfoodfacts.org/api/v2/product/{code}"
# Sister databases (same API) for what is not food: pets, cosmetics/hygiene, household products.
OTHER_DBS = [
    ("https://world.openpetfoodfacts.org/api/v2/product/{code}", "Mascotas"),
    ("https://world.openbeautyfacts.org/api/v2/product/{code}", "Higiene"),
    ("https://world.openproductsfacts.org/api/v2/product/{code}", "Hogar"),
]
FIELDS = "code,product_name,product_name_es,brands,nutriments,serving_size,image_small_url,quantity,product_quantity"


class FoodsUnavailable(Exception):
    """Open Food Facts did not answer."""


def _number(value):
    try:
        return round(float(value), 1)
    except (TypeError, ValueError):
        return None


def _package_grams(p):
    """Weight of the whole package in grams (ml counts as g), from Open Food Facts: 500 for «500 g»."""
    try:
        value = float(p.get("product_quantity"))
        if value > 0:
            return round(value, 1)
    except (TypeError, ValueError):
        pass
    import re
    m = re.search(r"(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|l|cl|ml)\b", str(p.get("quantity") or "").lower())
    if not m:
        return None
    n = float(m.group(1) or 1) * float(m.group(2).replace(",", "."))
    return round(n * {"kg": 1000, "g": 1, "l": 1000, "cl": 10, "ml": 1}[m.group(3)], 1)


def _normalize(p):
    n = p.get("nutriments") or {}
    brands = p.get("brands") or []
    if isinstance(brands, str):
        brands = [b.strip() for b in brands.split(",")]
    brand = ", ".join(b.split(":", 1)[-1].replace("-", " ").strip() for b in brands if b) or None
    kcal = _number(n.get("energy-kcal_100g"))
    if kcal is None and n.get("energy_100g") is not None:  # some products only give kJ
        kcal = _number(float(n["energy_100g"]) / 4.184)
    return {
        "code": p.get("code"),
        "name": (p.get("product_name_es") or p.get("product_name") or "").strip(),
        "brand": brand,
        "kcal_100g": kcal,
        "protein_100g": _number(n.get("proteins_100g")),
        "carbs_100g": _number(n.get("carbohydrates_100g")),
        "fat_100g": _number(n.get("fat_100g")),
        "serving_size": p.get("serving_size"),
        "package_g": _package_grams(p),
        "image_url": p.get("image_small_url"),
        "generic": False, "unit": None,
    }


def search(query, limit=20):
    """Products matching a text, Spanish first. Only products with calories are returned."""
    try:
        r = requests.get(SEARCH_URL, params={"q": query, "langs": "es", "page_size": limit, "fields": FIELDS},
                         headers={"User-Agent": USER_AGENT}, timeout=15)
        r.raise_for_status()
    except requests.RequestException as e:
        raise FoodsUnavailable(str(e)) from e
    products = [_normalize(p) for p in r.json().get("hits", [])]
    return [p for p in products if p["name"] and p["kcal_100g"] is not None]


def _fetch(url, code):
    """Raw product from one of the databases, or None."""
    try:
        r = requests.get(url.format(code=code), params={"fields": FIELDS},
                         headers={"User-Agent": USER_AGENT}, timeout=15)
    except requests.RequestException as e:
        raise FoodsUnavailable(str(e)) from e
    if r.status_code == 404:
        return None
    try:
        r.raise_for_status()
    except requests.RequestException as e:
        raise FoodsUnavailable(str(e)) from e
    product = r.json().get("product")
    return {**product, "code": code} if product else None


def by_barcode(code, anything=False):
    """One product by its barcode, or None. Food needs calories; with anything=True (shopping
    list) a product without them is fine and the pet/beauty/household databases are tried too."""
    found = _fetch(PRODUCT_URL, code)
    if found:
        result = _normalize(found)
        if result["name"] and (anything or result["kcal_100g"] is not None):
            return {**result, "category_hint": None}
    if not anything:
        return None
    for url, hint in OTHER_DBS:
        try:
            found = _fetch(url, code)
        except FoodsUnavailable:
            continue  # a sister database being down must not hide the others
        if found:
            result = _normalize(found)
            if result["name"]:
                return {**result, "category_hint": hint}
    return None
