import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from src.api_server import throttle
from src.api_server.main import app
from src.storage import db
from src.storage.user_auth import create_user


class SecurityTest(unittest.TestCase):
    def setUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self._patch = mock.patch.object(db, "DB_PATH", Path(self._dir.name) / "test.db")
        self._patch.start()
        db.init_db()
        create_user("ana", "contraseña-correcta-1")
        self.client = TestClient(app)

    def tearDown(self):
        self._patch.stop()
        self._dir.cleanup()

    def login(self, password, user="ana"):
        return self.client.post("/auth/login", data={"username": user, "password": password})

    def test_five_failures_lock_even_the_right_password_and_unlock_clears(self):
        for _ in range(4):
            self.assertEqual(self.login("mal").status_code, 401)
        self.assertEqual(self.login("mal").status_code, 429)              # 5th failure locks
        r = self.login("contraseña-correcta-1")                            # right password, still locked
        self.assertEqual(r.status_code, 429)
        self.assertIn("Prueba de nuevo", r.json()["detail"])
        self.assertGreater(int(r.headers["Retry-After"]), 200)
        throttle.reset_all()                                               # the owner's script
        self.assertEqual(self.login("contraseña-correcta-1").status_code, 200)

    def test_lock_grows_and_a_good_login_clears_the_failures(self):
        for _ in range(3):
            self.login("mal")
        self.assertEqual(self.login("contraseña-correcta-1").status_code, 200)   # clears the count
        for _ in range(4):
            self.assertEqual(self.login("mal").status_code, 401)                 # starts from zero again
        now = time.time()
        throttle.record_failure("ana", "testclient", now)                        # 5th: first lock = 5 min
        self.assertTrue(290 <= throttle.seconds_locked("ana", "testclient", now) <= 301)
        later = now + 400                                                        # lock over; fail 5 more times
        for _ in range(5):
            throttle.record_failure("ana", "testclient", later)
        self.assertTrue(590 <= throttle.seconds_locked("ana", "testclient", later) <= 601)   # second lock = 10 min

    def test_another_address_is_not_locked(self):
        for _ in range(5):
            self.login("mal")
        self.assertEqual(self.login("contraseña-correcta-1").status_code, 429)
        self.assertEqual(throttle.seconds_locked("ana", "192.168.1.50"), 0)

    def test_password_change_needs_the_current_one_and_signs_out_other_devices(self):
        token = self.login("contraseña-correcta-1").json()["access_token"]
        auth = {"Authorization": f"Bearer {token}"}
        self.assertEqual(self.client.get("/pantry/items", headers=auth).status_code, 200)
        bad = self.client.post("/auth/password", json={"current_password": "x", "new_password": "otra-contraseña-larga"}, headers=auth)
        self.assertEqual(bad.status_code, 403)
        short = self.client.post("/auth/password", json={"current_password": "contraseña-correcta-1", "new_password": "corta"}, headers=auth)
        self.assertEqual(short.status_code, 400)
        time.sleep(1.1)  # tokens carry whole seconds: make sure the old one is clearly older than the change
        ok = self.client.post("/auth/password", json={"current_password": "contraseña-correcta-1", "new_password": "otra-contraseña-larga"}, headers=auth)
        self.assertEqual(ok.status_code, 200)
        new_auth = {"Authorization": f"Bearer {ok.json()['access_token']}"}
        self.assertEqual(self.client.get("/pantry/items", headers=new_auth).status_code, 200)   # this device stays in
        self.assertEqual(self.client.get("/pantry/items", headers=auth).status_code, 401)       # the old token is dead
        self.assertEqual(self.login("contraseña-correcta-1").status_code, 401)
        self.assertEqual(self.login("otra-contraseña-larga").status_code, 200)

    def test_a_token_of_a_deleted_user_is_rejected(self):
        token = self.login("contraseña-correcta-1").json()["access_token"]
        with db.connect() as conn:
            conn.execute("DELETE FROM users")
        self.assertEqual(self.client.get("/pantry/items", headers={"Authorization": f"Bearer {token}"}).status_code, 401)

class AdminTest(SecurityTest):
    def setUp(self):
        super().setUp()
        create_user("jefe", "contraseña-del-jefe-1", role="admin")

    def headers(self, user="jefe", password="contraseña-del-jefe-1"):
        token = self.login(password, user).json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    def test_only_the_admin_gets_in(self):
        ana = self.headers("ana", "contraseña-correcta-1")
        for path in ("/admin/users", "/admin/status"):
            self.assertEqual(self.client.get(path, headers=ana).status_code, 403)
        self.assertEqual(self.client.get("/admin/users").status_code, 401)
        self.assertEqual(self.client.get("/auth/me", headers=ana).json()["role"], "user")
        self.assertEqual(self.client.get("/auth/me", headers=self.headers()).json()["role"], "admin")

    def test_status_reports_checks_without_secrets(self):
        from src.admin import status
        status._cache.update(at=0, value=None)
        with mock.patch.object(status, "_http_ok", return_value=(True, "responde en 5 ms")), \
             mock.patch.object(status, "_tailscale", return_value={"key": "tailscale", "label": "Tailscale", "ok": True, "detail": "Running"}), \
             mock.patch.object(status, "_web", return_value={"key": "web", "label": "Web", "ok": True, "detail": ""}):
            r = self.client.get("/admin/status?refresh=true", headers=self.headers())
        self.assertEqual(r.status_code, 200)
        keys = {c["key"] for c in r.json()["checks"]}
        self.assertTrue({"api", "db", "backup", "disk", "off", "security", "keys"} <= keys)
        self.assertNotIn("gsk_", r.text)   # a Groq key never appears

    def test_admin_creates_a_user_sets_her_password_and_unlocks(self):
        h = self.headers()
        self.assertEqual(self.client.post("/admin/users", json={"username": "emma", "password": "corta"}, headers=h).status_code, 400)
        r = self.client.post("/admin/users", json={"username": "Emma", "password": "contraseña-de-emma-1"}, headers=h)
        self.assertEqual(r.json(), {"created": "emma"})
        from src.storage import finance as households
        self.assertNotEqual(households.household_of("emma"), households.household_of("jefe"))   # private by default
        r2 = self.client.post("/admin/users", json={"username": "luis", "password": "contraseña-de-luis-1", "share_household": True}, headers=h)
        self.assertEqual(households.household_of("luis"), households.household_of("jefe"))       # only when asked
        self.assertEqual(self.client.post("/admin/users", json={"username": "emma", "password": "contraseña-de-emma-1"}, headers=h).status_code, 409)
        emma_token = self.login("contraseña-de-emma-1", "emma").json()["access_token"]
        time.sleep(1.1)
        self.assertEqual(self.client.post("/admin/users/emma/password", json={"new_password": "nueva-de-emma-2026"}, headers=h).status_code, 200)
        self.assertEqual(self.client.get("/auth/me", headers={"Authorization": f"Bearer {emma_token}"}).status_code, 401)  # signed out
        self.assertEqual(self.login("nueva-de-emma-2026", "emma").status_code, 200)
        for _ in range(5):
            self.login("mal", "emma")
        self.assertEqual(self.login("nueva-de-emma-2026", "emma").status_code, 429)
        self.assertEqual(self.client.post("/admin/users/emma/unlock", headers=h).json()["unlocked"], 1)
        self.assertEqual(self.login("nueva-de-emma-2026", "emma").status_code, 200)
        self.assertEqual(self.client.post("/admin/users/nadie/password", json={"new_password": "x" * 12}, headers=h).status_code, 404)


if __name__ == "__main__":
    unittest.main()
