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


if __name__ == "__main__":
    unittest.main()
