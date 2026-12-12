import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from src.api_server.deps import get_current_user
from src.api_server.main import app
from src.nutrition import service as nutrition
from src.pantry import service
from src.pantry.service import PantryError
from src.storage import db
from src.storage import finance as households

H = "brandon"


class TempDbTest(unittest.TestCase):
    def setUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self._patch = mock.patch.object(db, "DB_PATH", Path(self._dir.name) / "test.db")
        self._patch.start()
        db.init_db()

    def tearDown(self):
        self._patch.stop()
        self._dir.cleanup()

    def item(self, name, **kw):
        return service.save_item(H, {"name": name, **kw})

    def get(self, item_id):
        return next(i for i in service.list_items(H) if i["item_id"] == item_id)


class PantryTest(TempDbTest):
    def test_shopping_trip(self):
        milk = self.item("Leche", category="Lácteos y huevos", unit="botella", on_list=True, to_buy=6)
        salad = self.item("Ensalada", category="Comida preparada", on_list=True, to_buy=10)
        self.item("Sal", category="Despensa", quantity=1)
        service.set_checked(H, milk, True)
        service.set_checked(H, salad, True)
        self.assertEqual(sorted(service.finish_shopping(H)["bought"]), ["Ensalada", "Leche"])
        self.assertEqual((self.get(milk)["quantity"], self.get(milk)["on_list"]), (6, False))
        self.assertEqual(self.get(salad)["quantity"], 10)
        self.assertIsNotNone(self.get(salad)["last_bought"])
        self.assertEqual(service.finish_shopping(H)["bought"], [])  # nothing ticked any more

    def test_prices_go_to_finanzas_by_kind_of_product(self):
        from src.finance import service as finance
        from src.storage import finance as fin_repo
        account = finance.save_account(H, {"name": "Cuenta", "initial_balance": 100})
        milk = self.item("Leche", category="Lácteos y huevos", on_list=True, to_buy=2)
        dog = self.item("Comida perro", category="Mascotas", on_list=True, to_buy=1)
        paper = self.item("Papel higiénico", category="Higiene", on_list=True, to_buy=1)
        for i in (milk, dog, paper):
            service.set_checked(H, i, True)
        r = service.finish_shopping(H, "brandon", {milk: 1.1, dog: 20, paper: 5.5}, account)
        self.assertEqual({e["category"]: e["amount"] for e in r["expenses"]},
                         {"Supermercado": 2.2, "Mascotas": 20, "Ropa y cuidado personal": 5.5})
        self.assertEqual(self.get(dog)["price"], 20)
        moves = fin_repo.movements(H, limit=10)
        self.assertEqual(sorted(m["amount"] for m in moves), [-20, -5.5, -2.2])
        # without prices/account nothing is written
        service.set_list(H, milk, True)
        service.set_checked(H, milk, True)
        self.assertEqual(service.finish_shopping(H)["expenses"], [])

    def test_saved_list_can_be_loaded_again(self):
        milk = self.item("Leche", on_list=True, to_buy=6)
        eggs = self.item("Huevos", on_list=True, to_buy=12)
        tid = service.save_template(H, {"name": "La de siempre", "items": [{"item_id": milk, "to_buy": 6}, {"item_id": eggs, "to_buy": 12}, {"item_id": "nope", "to_buy": 1}]})
        self.assertEqual(service.list_templates(H)[0]["name"], "La de siempre")
        self.assertEqual(len(service.list_templates(H)[0]["items"]), 2)  # unknown product left out
        service.set_list(H, milk, False)
        service.set_list(H, eggs, False)
        self.assertEqual(sorted(service.apply_template(H, tid)["added"]), ["Huevos", "Leche"])
        self.assertEqual((self.get(eggs)["on_list"], self.get(eggs)["to_buy"]), (True, 12))
        with self.assertRaises(PantryError):
            service.save_template(H, {"name": "Vacía", "items": []})

    def test_receipt_updates_stock_creates_products_and_logs_the_spending(self):
        from src.finance import service as finance
        account = finance.save_account(H, {"name": "Cuenta", "initial_balance": 0})
        milk = self.item("Leche entera", category="Lácteos y huevos", quantity=1, on_list=True, to_buy=6)
        self.assertEqual(service.match_items(H, ["LECHE ENT. HACENDADO", "Pienso gato"]), [{"item_id": milk, "name": "Leche entera"}, None])
        r = service.apply_receipt(H, "brandon", [
            {"item_id": milk, "name": "Leche entera", "quantity": 6, "total": 5.4, "category": "Lácteos y huevos"},
            {"name": "Pienso gato", "quantity": 1, "total": 12.5, "category": "Mascotas"},
        ], account, "2026-12-11")
        self.assertEqual((r["updated"], r["created"]), (["Leche entera"], ["Pienso gato"]))
        self.assertEqual((self.get(milk)["quantity"], self.get(milk)["price"], self.get(milk)["on_list"]), (7, 0.9, False))
        self.assertEqual(sorted(e["category"] for e in r["expenses"]), ["Mascotas", "Supermercado"])
        self.assertEqual(sorted(m["amount"] for m in __import__("src.storage.finance", fromlist=["x"]).movements(H, limit=10)), [-12.5, -5.4])

    def test_weekly_menu_turns_into_a_shopping_list(self):
        import json
        from src.pantry import plan
        eggs = self.item("Huevos", category="Lácteos y huevos", unit="ud", quantity=4)
        self.item("Arroz", category="Despensa", unit="paquete", quantity=1)
        reply = {"days": [{"date": "2026-12-14", "meals": {
            "comida": {"name": "Arroz con huevo", "kcal": 600, "protein_g": 25, "ingredients": [
                {"name": "huevos", "quantity": 6, "unit": "ud", "category": "Lácteos y huevos"},
                {"name": "arroz", "quantity": 150, "unit": "g", "category": "Despensa"}]},
            "cena": {"name": "Ensalada de pollo", "kcal": 400, "protein_g": 35, "ingredients": [
                {"name": "pechuga de pollo", "quantity": 300, "unit": "g", "category": "Carne y pescado"}]}}}]}
        with mock.patch.object(plan, "chat", return_value="Aquí tienes: " + json.dumps(reply)):
            self.assertEqual(plan.generate_week(H, "2026-12-14", days=1, meals=("comida", "cena")), 2)
        got = plan.get_plan(H, "2026-12-14", "2026-12-14")
        self.assertEqual([g["dish"] for g in got], ["Arroz con huevo", "Ensalada de pollo"])
        lines = {l["name"].lower(): l for l in plan.shopping_preview(H, "2026-12-14", "2026-12-14")}
        self.assertEqual((lines["huevos"]["status"], lines["huevos"]["to_buy"]), ("falta", 2))      # needs 6, has 4
        self.assertEqual(lines["arroz"]["status"], "revisar")                                         # g vs paquete
        self.assertEqual((lines["pechuga de pollo"]["status"], lines["pechuga de pollo"]["item_id"]), ("falta", None))
        plan.apply_shopping(H, [{"name": "huevos", "item_id": eggs, "to_buy": 2},
                                {"name": "Pechuga de pollo", "unit": "g", "category": "Carne y pescado", "to_buy": 300}])
        on_list = {i["name"]: i["to_buy"] for i in service.list_items(H) if i["on_list"]}
        self.assertEqual(on_list, {"Huevos": 2, "Pechuga de pollo": 300})
        plan.delete_slot(H, "2026-12-14", "cena")
        self.assertEqual(len(plan.get_plan(H, "2026-12-14", "2026-12-14")), 1)

    def test_below_minimum_goes_back_on_the_list(self):
        milk = self.item("Leche", quantity=3, min_quantity=2)
        r = service.adjust(H, milk, -1)
        self.assertEqual((r["item"]["quantity"], r["added_to_list"]), (2, True))
        self.assertTrue(self.get(milk)["on_list"])
        self.assertEqual(service.adjust(H, milk, -5)["item"]["quantity"], 0)  # never negative

    def test_consume_logs_the_meal_and_takes_it_out(self):
        salad = self.item("Ensalada", quantity=10, grams_per_unit=250, kcal_per_unit=180, protein_per_unit=6)
        r = service.consume(H, "brandon", salad, 1, "2026-12-10", "comida")
        self.assertEqual(r["item"]["quantity"], 9)
        day = nutrition.day("brandon", "2026-12-10")
        [entry] = day["meals"]["comida"]
        self.assertEqual((entry["name"], entry["kcal"], entry["grams"], entry["protein_g"], entry["source"]),
                         ("Ensalada", 180, 250, 6, "despensa"))
        two = service.consume(H, "brandon", salad, 2, "2026-12-10", "cena")
        self.assertEqual(two["item"]["quantity"], 7)
        self.assertEqual(nutrition.day("brandon", "2026-12-10")["totals"]["kcal"], 540)

    def test_consume_by_weight_from_a_packet(self):
        muesli = self.item("Muesli", unit="paquete", quantity=1, grams_per_unit=500, kcal_per_unit=1750, protein_per_unit=50)
        r = service.consume(H, "ana", muesli, 1, "2026-12-12", "desayuno", grams=60)
        self.assertEqual(r["item"]["quantity"], 0.88)                     # 60 g of 500 g = 0.12 packets
        entry = nutrition.day("ana", "2026-12-12")["meals"]["desayuno"][0]
        self.assertEqual((entry["name"], entry["grams"], entry["kcal"], entry["protein_g"]), ("Muesli × 60 g", 60, 210, 6))
        nogram = self.item("Cosa", quantity=2, kcal_per_unit=100)
        with self.assertRaises(PantryError):
            service.consume(H, "ana", nogram, 1, "2026-12-12", "cena", grams=30)
        rice = self.item("Arroz suelto", unit="g", quantity=1000, kcal_per_unit=3.5)
        r2 = service.consume(H, "ana", rice, 1, "2026-12-12", "comida", grams=150)
        self.assertEqual(r2["item"]["quantity"], 850)

    def test_consume_without_calories_needs_them(self):
        bread = self.item("Pan", quantity=2)
        with self.assertRaises(PantryError):
            service.consume(H, "brandon", bread, 1, "2026-12-10", "desayuno")
        service.consume(H, "brandon", bread, 1, "2026-12-10", "desayuno", kcal=250)
        self.assertEqual(self.get(bread)["quantity"], 1)

    def test_validation_and_household(self):
        self.item("Leche")
        for bad in ({"name": " "}, {"name": "leche"}, {"name": "X", "unit": "saco"}, {"name": "Y", "category": "Nada"},
                    {"name": "Z", "quantity": -1}):
            with self.assertRaises(PantryError):
                service.save_item(H, bad)
        households.link("brandon", "brandon")
        households.link("ana", "brandon")
        self.assertEqual([i["name"] for i in service.list_items(households.household_of("ana"))], ["Leche"])
        self.assertEqual(service.list_items("luis"), [])


class ApiTest(TempDbTest):
    def test_round_trip(self):
        app.dependency_overrides[get_current_user] = lambda: H
        try:
            c = TestClient(app)
            self.assertEqual(c.put("/pantry/items/it_salad01", json={"name": "Ensalada", "quantity": 10, "kcal_per_unit": 180}).status_code, 200)
            self.assertEqual(c.post("/pantry/items/it_salad01/consume", json={"date": "2026-12-10", "meal": "comida"}).json()["item"]["quantity"], 9)
            self.assertEqual(c.post("/pantry/items/it_salad01/consume", json={"date": "2026-12-10", "meal": "brunch"}).status_code, 400)
            self.assertTrue(c.post("/pantry/items/it_salad01/list", json={"on_list": True, "to_buy": 5}).json()["on_list"])
            self.assertEqual(len(c.get("/pantry/items").json()["items"]), 1)
            self.assertEqual(c.delete("/pantry/items/it_salad01").status_code, 200)
        finally:
            app.dependency_overrides.clear()


if __name__ == "__main__":
    unittest.main()
