import io
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

import pandas as pd
from fastapi.testclient import TestClient

from src.api_server.deps import get_current_user
from src.api_server.main import app
from src.finance import importer, service
from src.finance.service import FinanceError
from src.storage import db
from src.storage import finance as repo

H = "brandon"

# Typical Spanish bank export: info lines first, ";" separator, decimal comma, thousands dot
STATEMENT = (
    "Cuenta;ES00 0000 0000 0000\n"
    "Titular;BRANDON\n"
    "\n"
    "Fecha operación;Fecha valor;Concepto;Importe;Saldo\n"
    "02/12/2026;02/12/2026;COMPRA MERCADONA VALENCIA;-45,30;1.954,70\n"
    "03/12/2026;03/12/2026;NETFLIX.COM;-12,99;1.941,71\n"
    "03/12/2026;03/12/2026;CAFETERIA LUNA;-1,50;1.940,21\n"
    "03/12/2026;03/12/2026;CAFETERIA LUNA;-1,50;1.938,71\n"
    "05/12/2026;05/12/2026;NOMINA DICIEMBRE;1.850,00;3.788,71\n"
    "06/12/2026;06/12/2026;;-3,00;3.785,71\n"
)


class TempDbTest(unittest.TestCase):
    def setUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self._patch = mock.patch.object(db, "DB_PATH", Path(self._dir.name) / "test.db")
        self._patch.start()
        db.init_db()
        self.acc = service.save_account(H, {"name": "Cuenta nómina", "initial_balance": 1000})

    def tearDown(self):
        self._patch.stop()
        self._dir.cleanup()

    def mov(self, amount, d=None, category="supermercado", concept="Compra", account=None):
        return service.save_movement(H, "brandon", {"account_id": account or self.acc, "date": d or service.today().isoformat(),
                                                    "amount": amount, "concept": concept, "category_id": category})


class HouseholdTest(TempDbTest):
    def test_partner_sees_the_same_data(self):
        self.assertEqual(service.household("ana"), "ana")  # never linked: household of one
        repo.link("brandon", "brandon")
        repo.link("ana", "brandon")
        self.assertEqual(service.household("ana"), "brandon")
        self.assertEqual(repo.members("brandon"), ["ana", "brandon"])
        self.assertEqual([a["name"] for a in service.accounts(service.household("ana"))], ["Cuenta nómina"])
        self.assertEqual(service.accounts("luis"), [])


class MoneyTest(TempDbTest):
    def test_balance_and_validation(self):
        service.ensure_setup(H)
        self.mov(-50)
        self.mov(200, category="nomina")
        self.assertEqual(service.accounts(H)[0]["balance"], 1150)
        for bad in ({"amount": 0}, {"amount": "x"}, {"account_id": "nope"}, {"date": "ayer"}, {"concept": " "},
                    {"category_id": "nope"}):
            with self.assertRaises(FinanceError):
                service.save_movement(H, "brandon", {"account_id": self.acc, "date": "2026-12-01", "amount": -1,
                                                     "concept": "x", **bad})

    def test_dashboard_month_and_transfers(self):
        service.ensure_setup(H)
        t = service.today()
        savings = service.save_account(H, {"name": "Ahorro", "kind": "ahorro"})
        self.mov(-60)
        self.mov(-40, category="restaurantes")
        self.mov(2000, category="nomina")
        self.mov(-300, category="traspaso")              # out of the main account...
        self.mov(300, category="traspaso", account=savings)  # ...into savings: not spending
        self.mov(-25, d=(t.replace(day=1) - timedelta(days=1)).isoformat())  # last month
        service.save_category(H, {"category_id": "ocio", "name": "Ocio y viajes", "budget_monthly": 150})
        service.save_subscription(H, {"name": "Netflix", "amount": 12.99, "period": "mensual", "next_date": t.isoformat()})
        service.save_subscription(H, {"name": "Seguro", "amount": 120, "period": "anual", "next_date": t.isoformat()})
        d = service.dashboard(H)
        self.assertEqual(d["month"], {"spent": 100, "income": 2000, "saved": 1900})
        self.assertEqual(d["prev_month"]["spent"], 25)
        self.assertEqual(d["balance"], 1000 - 60 - 40 + 2000 - 25)
        self.assertEqual(d["fixed_monthly"], 22.99)
        self.assertEqual({c["category_id"]: c["spent"] for c in d["by_category"]}["ocio"], 0)  # budget shown
        self.assertEqual(d["daily"][t.day - 1]["this"], 100)
        self.assertEqual(len(d["months"]), 6)

    def test_subscription_dates_roll_forward(self):
        old = (service.today() - timedelta(days=40)).isoformat()
        service.save_subscription(H, {"name": "Spotify", "amount": 11.99, "period": "mensual", "next_date": old})
        [s] = service.subscriptions(H)
        self.assertGreaterEqual(s["next_date"], service.today().isoformat())
        self.assertEqual(repo.list_rows("fin_subscriptions", H, "name")[0]["next_date"], s["next_date"])
        self.assertEqual(service.add_months(date(2026, 1, 31), 1), date(2026, 2, 28))

    def test_goal(self):
        gid = service.save_goal(H, {"name": "PC nuevo", "target": 2700, "saved": 500})
        self.assertEqual(repo.get_row("fin_goals", H, gid)["saved"], 500)
        with self.assertRaises(FinanceError):
            service.save_goal(H, {"name": "x", "target": 0})


class ImportTest(TempDbTest):
    def test_parsers(self):
        for text, value in (("-45,30", -45.30), ("1.954,70", 1954.70), ("1,234.56", 1234.56), ("1.234", 1234),
                            ("12.5", 12.5), ("(8,00)", -8), ("1 200,00 €", 1200), ("", None), ("abc", None)):
            self.assertEqual(importer.parse_amount(text), value, text)
        for text, value in (("02/12/2026", "2026-12-02"), ("2026-12-02", "2026-12-02"), ("2/12/26", "2026-12-02"),
                            ("02-12-2026 10:22", "2026-12-02"), ("46358", "2026-12-02"), ("hola", None)):
            self.assertEqual(importer.parse_date(text), value, text)

    def test_preview_finds_table_and_guesses_columns(self):
        p = importer.preview(STATEMENT.encode("cp1252"), "extracto.csv")
        self.assertEqual(p["headers"][:3], ["Fecha operación", "Fecha valor", "Concepto"])
        self.assertEqual(p["mapping"], {"date": 0, "concept": 2, "amount": 3, "amount_out": None, "amount_in": None})
        self.assertEqual(len(p["rows"]), 6)

    def test_commit_categorizes_and_skips_duplicates(self):
        service.ensure_setup(H)
        p = importer.preview(STATEMENT.encode("utf-8"), "extracto.csv")
        r = importer.commit(H, "brandon", self.acc, p["mapping"], p["rows"])
        self.assertEqual(r, {"imported": 5, "duplicates": 0, "invalid": 1, "categorized": 5})
        cats = {m["concept"]: m["category_id"] for m in repo.movements(H)}
        self.assertEqual(cats["COMPRA MERCADONA VALENCIA"], "supermercado")
        self.assertEqual(cats["NETFLIX.COM"], "suscripciones")
        self.assertEqual(cats["NOMINA DICIEMBRE"], "nomina")
        self.assertEqual(cats["CAFETERIA LUNA"], "restaurantes")
        self.assertEqual(sum(1 for m in repo.movements(H) if m["concept"] == "CAFETERIA LUNA"), 2)  # both coffees
        again = importer.commit(H, "brandon", self.acc, p["mapping"], p["rows"])
        self.assertEqual((again["imported"], again["duplicates"]), (0, 5))
        self.assertEqual(service.accounts(H)[0]["balance"], round(1000 - 45.30 - 12.99 - 3 + 1850, 2))

    def test_learns_category_from_past_choices(self):
        service.ensure_setup(H)
        self.mov(-1.5, category="ocio", concept="CAFETERIA LUNA")
        p = importer.preview(STATEMENT.encode("utf-8"), "e.csv")
        importer.commit(H, "brandon", self.acc, p["mapping"], p["rows"])
        imported = [m for m in repo.movements(H) if m["concept"] == "CAFETERIA LUNA" and m["source"] == "import"]
        self.assertEqual({m["category_id"] for m in imported}, {"ocio"})

    def test_excel_with_debit_credit_columns(self):
        df = pd.DataFrame([["Fecha", "Descripción", "Cargo", "Abono"],
                           [pd.Timestamp("2026-12-01"), "Bizum de Ana", None, 20.0],
                           [pd.Timestamp("2026-12-02"), "Repsol", 50.0, None]])
        buf = io.BytesIO()
        df.to_excel(buf, header=False, index=False)
        p = importer.preview(buf.getvalue(), "movimientos.xlsx")
        self.assertEqual((p["mapping"]["amount_out"], p["mapping"]["amount_in"]), (2, 3))
        service.ensure_setup(H)
        importer.commit(H, "brandon", self.acc, p["mapping"], p["rows"])
        amounts = {m["concept"]: m["amount"] for m in repo.movements(H)}
        self.assertEqual(amounts, {"Bizum de Ana": 20, "Repsol": -50})
        with self.assertRaises(FinanceError):
            importer.preview(b"xx", "viejo.xls")


class ApiTest(TempDbTest):
    def setUp(self):
        super().setUp()
        app.dependency_overrides[get_current_user] = lambda: H
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()
        super().tearDown()

    def test_round_trip(self):
        c = self.client
        self.assertGreater(len(c.get("/finance/setup").json()["categories"]), 10)
        body = {"account_id": self.acc, "date": "2026-12-05", "amount": -20, "concept": "Cena", "category_id": "restaurantes"}
        self.assertEqual(c.put("/finance/movements/mov_test01", json=body).status_code, 200)
        self.assertEqual(c.put("/finance/movements/mov_test01", json={**body, "amount": 0}).status_code, 400)
        self.assertEqual(c.delete(f"/finance/accounts/{self.acc}").status_code, 400)  # has movements
        self.assertEqual(c.delete("/finance/categories/restaurantes").status_code, 400)
        r = c.post("/finance/import/preview", files={"file": ("e.csv", STATEMENT.encode(), "text/csv")})
        self.assertEqual(r.status_code, 200)
        r = c.post("/finance/import/commit", json={"account_id": self.acc, "mapping": r.json()["mapping"], "rows": r.json()["rows"]})
        self.assertEqual(r.json()["imported"], 5)
        self.assertIn("balance", c.get("/finance/dashboard").json())


if __name__ == "__main__":
    unittest.main()
