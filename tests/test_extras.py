import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from src.api_server.deps import get_current_user
from src.api_server.main import app
from src.pantry import service
from src.storage import db

H = "casa"


class ExtrasTest(unittest.TestCase):
    def setUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self._patch = mock.patch.object(db, "DB_PATH", Path(self._dir.name) / "test.db")
        self._patch.start()
        db.init_db()
        app.dependency_overrides[get_current_user] = lambda: "ana"
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()
        self._patch.stop()
        self._dir.cleanup()

    def test_notes_to_myself(self):
        self.assertEqual(self.client.post("/feedback", json={"text": "  "}).status_code, 400)
        nid = self.client.post("/feedback", json={"text": "El botón es pequeño", "kind": "fallo"}).json()["note_id"]
        self.client.post("/feedback", json={"text": "Añadir gráficos", "kind": "rarísimo"})   # unknown kind → idea
        notes = self.client.get("/feedback").json()
        self.assertEqual({n["kind"] for n in notes}, {"fallo", "idea"})
        self.assertEqual(self.client.post(f"/feedback/{nid}/done", json={"done": True}).status_code, 200)
        self.assertEqual([n["text"] for n in self.client.get("/feedback").json()][-1], "El botón es pequeño")  # done ones go last
        self.assertEqual(self.client.delete(f"/feedback/{nid}").status_code, 200)
        self.assertEqual(self.client.delete(f"/feedback/{nid}").status_code, 404)

    def test_expiry_dates(self):
        today = date.today()
        soon = service.save_item(H, {"name": "Yogur", "quantity": 2, "expires": (today + timedelta(days=2)).isoformat()})
        service.save_item(H, {"name": "Arroz", "quantity": 1, "expires": (today + timedelta(days=200)).isoformat()})
        service.save_item(H, {"name": "Leche vieja", "quantity": 1, "expires": (today - timedelta(days=1)).isoformat()})
        service.save_item(H, {"name": "Sal", "quantity": 1})
        self.assertEqual([(e["name"], e["days_left"]) for e in service.expiring(H)], [("Leche vieja", -1), ("Yogur", 2)])
        self.assertEqual(next(i for i in service.list_items(H) if i["item_id"] == soon)["days_left"], 2)
        # editing the product without touching the date keeps it
        service.save_item(H, {"item_id": soon, "name": "Yogur", "quantity": 1})
        self.assertEqual(next(i for i in service.list_items(H) if i["item_id"] == soon)["days_left"], 2)
        with self.assertRaises(service.PantryError):
            service.save_item(H, {"name": "X", "expires": "mañana"})

    def test_week_summary_shape(self):
        r = self.client.get("/summary/week")
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertTrue({"nutrition", "training", "activity", "money", "expiring", "moods"} <= set(data))
        self.assertIn(data["moods"]["fit"], ("happy", "normal"))

    def test_exercise_without_the_watch(self):
        from src.training import extra
        reply = '{"items": [{"name": "Saco de boxeo", "minutes": 10, "kcal": 110}, {"name": "Flexiones", "minutes": 4, "kcal": 30}], "notes": "Supuesto 80 kg"}'
        with mock.patch.object(extra, "chat", return_value="Claro: " + reply):
            r = self.client.post("/extra-activity/estimate", json={"text": "10 min de saco y 3x10 flexiones"})
        self.assertEqual((r.status_code, r.json()["kcal"], r.json()["minutes"]), (200, 140, 14))
        self.assertEqual(self.client.post("/extra-activity/estimate", json={"text": "x"}).status_code, 400)
        with mock.patch.object(extra, "chat", return_value="no sé"):
            self.assertEqual(self.client.post("/extra-activity/estimate", json={"text": "hice cosas raras"}).status_code, 400)
        today = date.today().isoformat()
        eid = self.client.post("/extra-activity", json={"title": "Saco + flexiones", "kcal": 140, "minutes": 14, "items": r.json()["items"]}).json()["entry_id"]
        self.assertEqual(self.client.post("/extra-activity", json={"kcal": 0}).status_code, 400)
        listing = self.client.get("/extra-activity?days=7").json()
        self.assertEqual((listing[0]["date"], listing[0]["kcal"], len(listing[0]["items"])), (today, 140, 2))
        self.assertEqual(self.client.get("/summary/week").json()["extra_kcal_today"], 140)
        self.assertEqual(self.client.get("/summary/week").json()["training"]["sessions"], 1)     # it counts as a training day
        self.assertEqual(self.client.get("/summary/week").json()["moods"]["fit"], "happy")        # trained today
        self.assertEqual(self.client.delete(f"/extra-activity/{eid}").status_code, 200)
        self.assertEqual(self.client.delete(f"/extra-activity/{eid}").status_code, 400)

    def test_injury_pref_reaches_the_coach(self):
        self.assertEqual(self.client.get("/prefs/injury").json()["value"], "")
        self.client.put("/prefs/injury", json={"value": "esguince de tobillo, sin pádel"})
        self.assertEqual(self.client.get("/prefs/injury").json()["value"], "esguince de tobillo, sin pádel")
        from src.ai import wellness_agent
        self.assertIn("esguince de tobillo", wellness_agent.build_context("ana"))
        self.client.put("/prefs/injury", json={"value": ""})
        self.assertNotIn("esguince", wellness_agent.build_context("ana"))
        self.assertEqual(self.client.get("/prefs/otra").status_code, 404)


if __name__ == "__main__":
    unittest.main()
