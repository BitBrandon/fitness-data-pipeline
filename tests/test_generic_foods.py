import unittest

from src.nutrition import generic

# Drinks with alcohol: its calories are not in protein/carbs/fat
ALCOHOL = {"Cerveza", "Vino tinto"}


class GenericFoodsTest(unittest.TestCase):
    def test_the_eggs_from_the_breakfast(self):
        self.assertEqual(generic.search("huevos fritos")[0]["name"], "Huevo frito")
        self.assertEqual(generic.search("huevo frito")[0]["unit"], {"label": "huevo", "plural": "huevos", "grams": 50})
        self.assertIn("Huevo revuelto", [f["name"] for f in generic.search("huevos revueltos")])
        names = [f["name"] for f in generic.search("huevo")]
        self.assertTrue({"Huevo frito", "Huevo cocido", "Huevo revuelto", "Tortilla francesa"} <= set(names))

    def test_accents_plurals_and_extra_words(self):
        self.assertEqual(generic.search("platano")[0]["name"], "Plátano")
        self.assertEqual(generic.search("lentejas")[0]["name"], "Lentejas cocidas")
        self.assertEqual(generic.search("arroz cocido")[0]["name"], "Arroz blanco cocido")
        self.assertIn("Crema de cacao (tipo Nutella)", [f["name"] for f in generic.search("nutella")])
        self.assertEqual(generic.search("xyzxyz"), [])
        self.assertEqual(generic.search("  "), [])

    def test_unit_plurals(self):
        for singular, plural in (("huevo", "huevos"), ("ración", "raciones"), ("yogur", "yogures"),
                                 ("sándwich", "sándwiches"), ("tortilla de 2 huevos", "tortillas de 2 huevos"),
                                 ("nugget", "nuggets"), ("kiwi", "kiwis")):
            self.assertEqual(generic.pluralize(singular), plural)

    def test_data_is_consistent(self):
        """Calories must roughly match 4·protein + 4·carbs + 9·fat (typos show up here)."""
        seen = set()
        for g in generic.GENERIC:
            self.assertNotIn(g["name"], seen, "duplicate food")
            seen.add(g["name"])
            if g["name"] in ALCOHOL:
                continue
            atwater = 4 * g["protein_100g"] + 4 * g["carbs_100g"] + 9 * g["fat_100g"]
            tolerance = max(0.2 * g["kcal_100g"], 8)
            self.assertLessEqual(abs(atwater - g["kcal_100g"]), tolerance, f"{g['name']}: {g['kcal_100g']} vs {atwater}")
            if g["unit"]:
                self.assertTrue(0 < g["unit"]["grams"] <= 500, g["name"])


if __name__ == "__main__":
    unittest.main()
