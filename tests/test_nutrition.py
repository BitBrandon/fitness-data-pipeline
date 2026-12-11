import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import anthropic
from fastapi.testclient import TestClient

from src.api import claude_vision
from src.api_server.deps import get_current_user
from src.api_server.main import app
from src.nutrition import foods, service
from src.nutrition.service import NutritionError
from src.storage import db

USER = "ana"


class TempDbTest(unittest.TestCase):
    def setUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self._patch = mock.patch.object(db, "DB_PATH", Path(self._dir.name) / "test.db")
        self._patch.start()
        db.init_db()

    def tearDown(self):
        self._patch.stop()
        self._dir.cleanup()


def entry(entry_id="e_00000001", **kw):
    return {"entry_id": entry_id, "date": "2026-12-09", "meal": "comida", "name": "Arroz blanco cocido",
            "grams": 200, "kcal": 260, "protein_g": 5.4, "carbs_g": 56, "fat_g": 0.6, "source": "ia", **kw}


class EntryTest(TempDbTest):
    def test_day_groups_by_meal_with_totals(self):
        service.save_entry(USER, entry())
        service.save_entry(USER, entry("e_00000002", meal="cena", name="Yogur", kcal=98, protein_g=None))
        d = service.day(USER, "2026-12-09")
        self.assertEqual(d["totals"]["kcal"], 358)
        self.assertEqual(d["totals"]["protein_g"], 5.4)
        self.assertEqual(len(d["meals"]["comida"]), 1)
        self.assertEqual(d["meals"]["desayuno"], [])
        self.assertEqual(service.day("luis", "2026-12-09")["totals"]["kcal"], 0)

    def test_saving_twice_replaces(self):
        service.save_entry(USER, entry())
        service.save_entry(USER, entry(kcal=300))
        self.assertEqual(service.day(USER, "2026-12-09")["totals"]["kcal"], 300)

    def test_summary(self):
        today = service.today()
        service.save_entry(USER, entry(date=today))
        service.save_entry(USER, entry("e_00000002", date=today, kcal=100))
        service.save_entry(USER, entry("e_00000003", date="2020-01-01", kcal=999))
        [row] = service.summary(USER, 30)
        self.assertEqual((row["date"], row["kcal"], row["entries"]), (today, 360, 2))

    def test_rejects_bad_input(self):
        for bad in (entry(meal="brunch"), entry(kcal=None), entry(kcal=-5), entry(name="  "),
                    entry(date="ayer"), entry(entry_id="x"), entry(grams=99999)):
            with self.assertRaises(NutritionError):
                service.save_entry(USER, bad)


class FoodsTest(unittest.TestCase):
    def test_normalize(self):
        p = foods._normalize({"code": "123", "product_name": "Greek", "product_name_es": "Yogur griego ",
                              "brands": ["xx:danone"], "nutriments": {"energy_100g": 418.4, "proteins_100g": 4.6}})
        self.assertEqual((p["name"], p["brand"], p["kcal_100g"], p["protein_100g"]), ("Yogur griego", "danone", 100.0, 4.6))


class VisionTest(unittest.TestCase):
    def test_not_available_without_key(self):
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "", "GROQ_API_KEY": ""}):
            self.assertFalse(claude_vision.available())

    def test_rejects_bad_image_before_calling(self):
        with self.assertRaises(claude_vision.VisionError):
            claude_vision.analyze_meal_photo(b"x", "application/pdf")
        with self.assertRaises(claude_vision.VisionError):
            claude_vision.analyze_meal_photo(b"x" * (claude_vision.MAX_BYTES + 1), "image/jpeg")

    def test_parsed_result_and_refusal(self):
        estimate = claude_vision.MealEstimate(items=[claude_vision.FoodItem(
            name="Arroz", grams=200, kcal=260, protein_g=5, carbs_g=56, fat_g=1)], notes="ok")
        fake = mock.MagicMock()
        fake.beta.messages.parse.return_value = SimpleNamespace(stop_reason="end_turn", parsed_output=estimate)
        with mock.patch.object(claude_vision.anthropic, "Anthropic", return_value=fake):
            self.assertEqual(claude_vision.analyze_meal_photo(b"img", "image/jpeg").items[0].name, "Arroz")
            kwargs = fake.beta.messages.parse.call_args.kwargs
            self.assertEqual(kwargs["model"], "claude-opus-5-5")
            self.assertIs(kwargs["output_format"], claude_vision.MealEstimate)
            fake.beta.messages.parse.return_value = SimpleNamespace(stop_reason="refusal", parsed_output=None)
            with self.assertRaises(claude_vision.VisionError):
                claude_vision.analyze_meal_photo(b"img", "image/jpeg")

    def test_real_sdk_accepts_the_request(self):
        """Builds the real request against a closed port: a wrong parameter would raise TypeError."""
        real = anthropic.Anthropic
        with mock.patch.object(claude_vision.anthropic, "Anthropic",
                               lambda: real(api_key="test", base_url="http://127.0.0.1:9", max_retries=0)):
            with self.assertRaisesRegex(claude_vision.VisionError, "conexión"):
                claude_vision.analyze_meal_photo(b"\x89PNG", "image/png")


class ApiTest(TempDbTest):
    def setUp(self):
        super().setUp()
        app.dependency_overrides[get_current_user] = lambda: USER
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()
        super().tearDown()

    def test_entry_round_trip_and_photo_without_key(self):
        body = {k: v for k, v in entry().items() if k != "entry_id"}
        self.assertEqual(self.client.put("/nutrition/entries/e_00000001", json=body).status_code, 200)
        self.assertEqual(self.client.get("/nutrition/day?date=2026-12-09").json()["totals"]["kcal"], 260)
        self.assertEqual(self.client.put("/nutrition/entries/e_00000001", json={**body, "meal": "x"}).status_code, 400)
        self.assertEqual(self.client.delete("/nutrition/entries/e_00000001").status_code, 200)
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "", "GROQ_API_KEY": ""}):
            self.assertFalse(self.client.get("/nutrition/config").json()["photo_analysis"])
            r = self.client.post("/nutrition/analyze", files={"photo": ("a.jpg", b"x", "image/jpeg")})
            self.assertEqual(r.status_code, 503)


if __name__ == "__main__":
    unittest.main()


class MyFoodsTest(TempDbTest):
    def test_saved_dish_logs_scaled_and_counts_uses(self):
        fid = service.save_my_food(USER, {"name": "Mi arroz con huevo y soja", "grams": 350, "kcal": 640, "protein_g": 30})
        self.assertEqual(service.save_my_food(USER, {"name": "mi arroz CON huevo y soja", "kcal": 600}), fid)  # same name: updates
        self.assertEqual(len(service.my_foods(USER)), 1)
        service.log_my_food(USER, fid, "2026-12-10", "desayuno")
        service.log_my_food(USER, fid, "2026-12-10", "cena", 1.5)
        day = service.day(USER, "2026-12-10")
        [one] = day["meals"]["desayuno"]
        [more] = day["meals"]["cena"]
        self.assertEqual((one["name"], one["kcal"]), ("mi arroz CON huevo y soja", 600))  # the last save renames it
        self.assertEqual((more["name"], more["kcal"]), ("mi arroz CON huevo y soja × 1,5", 900))
        self.assertEqual(service.my_foods(USER)[0]["uses"], 2)
        with self.assertRaises(NutritionError):
            service.log_my_food(USER, fid, "2026-12-10", "cena", 0)
        with self.assertRaises(NutritionError):
            service.log_my_food(USER, "nope", "2026-12-10", "cena")

    def test_recent_groups_and_repeat_scales_the_count(self):
        today = service.today()
        service.save_entry(USER, entry("e_00000001", date=today, name="Huevo frito × 2", kcal=196, source="manual"))
        service.save_entry(USER, entry("e_00000002", date=today, name="Huevo frito × 2", kcal=196, source="manual", meal="cena"))
        service.save_entry(USER, entry("e_00000003", date=today, name="Yogur", kcal=61, source="manual"))
        service.save_entry(USER, entry("e_00000004", date=today, name="Ensalada", kcal=180, source="despensa"))
        recent = service.recent(USER)
        self.assertEqual({r["name"]: r["times"] for r in recent}, {"Huevo frito × 2": 2, "Yogur": 1})  # pantry left out
        egg = next(r for r in recent if r["name"].startswith("Huevo"))
        service.repeat_entry(USER, egg["entry_id"], today, "cena", 1.5)
        names = {e["name"]: e["kcal"] for e in service.day(USER, today)["meals"]["cena"]}
        self.assertEqual(names["Huevo frito × 3"], 294)
        service.save_my_food(USER, {"name": "yogur", "kcal": 61})
        self.assertTrue(next(r for r in service.recent(USER) if r["name"] == "Yogur")["saved"])

    def test_weekly_averages_only_logged_days_and_weight(self):
        from datetime import date, timedelta
        t = date.fromisoformat(service.today())
        day = lambda n: (t - timedelta(days=n)).isoformat()
        service.save_entry(USER, entry("e_00000001", date=day(0), kcal=2000, protein_g=100))
        service.save_entry(USER, entry("e_00000002", date=day(1), kcal=2400, protein_g=140))
        service.save_entry(USER, entry("e_00000003", date=day(1), kcal=100, protein_g=0))
        service.save_entry(USER, entry("e_00000004", date=day(9), kcal=1800, protein_g=90))  # previous week
        db.write_rows("body_weight", [{"user_id": USER, "date": day(8), "weight": 80.0},
                                      {"user_id": USER, "date": day(0), "weight": 79.2}])
        w = service.weekly(USER)
        self.assertEqual(len(w["days"]), 7)
        self.assertEqual(w["days"][-1]["kcal"], 2000)
        self.assertIsNone(w["days"][0]["kcal"])  # not logged ≠ 0
        self.assertEqual((w["this_week"]["days_logged"], w["this_week"]["avg_kcal"], w["this_week"]["avg_protein_g"]), (2, 2250, 120.0))
        self.assertEqual((w["prev_week"]["days_logged"], w["prev_week"]["avg_kcal"]), (1, 1800))
        self.assertEqual((w["weight"]["latest"], w["weight"]["change_vs_week_ago"]), (79.2, -0.8))
        self.assertIsNone(service.weekly("luis")["this_week"]["avg_kcal"])


class MyFoodsApiTest(TempDbTest):
    def test_round_trip(self):
        app.dependency_overrides[get_current_user] = lambda: USER
        try:
            c = TestClient(app)
            self.assertEqual(c.put("/nutrition/my-foods/mf_test0001", json={"name": "Mi plato", "kcal": 500, "grams": 300}).status_code, 200)
            self.assertEqual(c.put("/nutrition/my-foods/mf_test0002", json={"name": " ", "kcal": 5}).status_code, 400)
            r = c.post("/nutrition/my-foods/mf_test0001/log", json={"date": "2026-12-10", "meal": "comida", "multiplier": 2})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(c.get("/nutrition/day?date=2026-12-10").json()["totals"]["kcal"], 1000)
            entry_id = c.get("/nutrition/recent").json()[0]["entry_id"]
            self.assertEqual(c.post(f"/nutrition/entries/{entry_id}/repeat", json={"date": "2026-12-10", "meal": "cena"}).status_code, 200)
            self.assertEqual(c.post("/nutrition/entries/nope/repeat", json={"date": "2026-12-10", "meal": "cena"}).status_code, 400)
            self.assertIn("this_week", c.get("/nutrition/weekly").json())
            self.assertEqual(c.delete("/nutrition/my-foods/mf_test0001").status_code, 200)
            self.assertEqual(c.delete("/nutrition/my-foods/mf_test0001").status_code, 404)
        finally:
            app.dependency_overrides.clear()
