import tempfile
import unittest
from pathlib import Path
from unittest import mock

from scripts.migrate_hevy_history import plan_migration
from src.storage import db
from src.storage import training as repo
from src.training import service
from src.training.catalog import CATALOG, HEVY_NAMES_EN, HEVY_NAMES_ES
from src.training.service import TrainingError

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


def workout(session_id="s_0000000001", started="2026-12-09T18:00:00", ended="2026-12-09T19:05:00"):
    return {
        "session_id": session_id, "title": "Push", "started_at": started, "ended_at": ended,
        "exercises": [
            {"exercise_id": "press_banca_barra", "sets": [
                {"set_type": "warmup", "weight": 40, "reps": 10},
                {"weight": 80, "reps": 8},
                {"weight": 85, "reps": 6, "duration_s": 999},  # duration is ignored for weight_reps
            ]},
            {"exercise_id": "plancha", "sets": [{"duration_s": 60, "weight": 20}]},
            {"exercise_id": "flexiones", "sets": [{"reps": 20}, {}]},  # empty row is dropped
        ],
    }


class CatalogTest(unittest.TestCase):
    def test_every_hevy_name_points_to_the_catalog(self):
        for name, ex_id in {**HEVY_NAMES_EN, **HEVY_NAMES_ES}.items():
            self.assertIn(ex_id, CATALOG, name)

    def test_names_are_unique(self):
        names = [e["name"].lower() for e in CATALOG.values()]
        self.assertEqual(len(names), len(set(names)))


class SessionTest(TempDbTest):
    def test_save_and_read_back(self):
        service.save_session(USER, workout())
        detail = service.session_detail(USER, "s_0000000001")
        self.assertEqual([e["exercise_id"] for e in detail["exercises"]],
                         ["press_banca_barra", "plancha", "flexiones"])
        bench = detail["exercises"][0]["sets"]
        self.assertEqual(bench[0]["set_type"], "warmup")
        self.assertIsNone(bench[2]["duration_s"])
        plank = detail["exercises"][1]["sets"][0]
        self.assertEqual((plank["duration_s"], plank["weight"]), (60, None))
        self.assertEqual(len(detail["exercises"][2]["sets"]), 1)

    def test_list_has_totals(self):
        service.save_session(USER, workout())
        [s] = service.session_list(USER)
        self.assertEqual(s["duration_min"], 65)
        self.assertEqual(s["total_sets"], 5)
        self.assertEqual(s["total_volume"], 40 * 10 + 80 * 8 + 85 * 6)

    def test_saving_twice_does_not_duplicate(self):
        service.save_session(USER, workout())
        service.save_session(USER, workout())
        self.assertEqual(len(service.session_list(USER)), 1)
        self.assertEqual(len(db.read_rows("workouts", USER)), 4)

    def test_flat_table_and_derived_tables_are_rebuilt(self):
        service.save_session(USER, workout())
        flat = db.read_rows("workouts", USER)
        self.assertEqual({r["exercise"] for r in flat}, {"Press de banca (barra)", "Flexiones"})
        self.assertEqual(flat[0]["date"], "09 Dec 2026, 18:00")
        prs = {r["exercise"]: r["pr_weight"] for r in db.read_rows("prs", USER)}
        self.assertEqual(prs["Press de banca (barra)"], 85)

        service.delete_session(USER, "s_0000000001")
        self.assertEqual(db.read_rows("workouts", USER), [])
        self.assertEqual(db.read_rows("prs", USER), [])

    def test_utc_times_are_stored_in_local_time(self):
        service.save_session(USER, workout(started="2026-07-01T16:00:00Z", ended="2026-07-01T17:00:00Z"))
        self.assertEqual(service.session_detail(USER, "s_0000000001")["started_at"], "2026-07-01T18:00:00")

    def test_last_sets(self):
        service.save_session(USER, workout("s_0000000001", "2026-12-01T18:00:00", None))
        newer = workout("s_0000000002", "2026-12-08T18:00:00", None)
        newer["exercises"] = [{"exercise_id": "press_banca_barra", "sets": [{"weight": 90, "reps": 5}]}]
        service.save_session(USER, newer)
        last = repo.last_sets(USER, ["press_banca_barra", "plancha", "sentadilla_barra"])
        self.assertEqual(last["press_banca_barra"]["sets"][0]["weight"], 90)
        self.assertEqual(last["plancha"]["started_at"], "2026-12-01T18:00:00")
        self.assertNotIn("sentadilla_barra", last)

    def test_rejects_bad_input(self):
        bad = workout()
        bad["exercises"][0]["exercise_id"] = "no_existe"
        with self.assertRaises(TrainingError):
            service.save_session(USER, bad)
        empty = workout()
        empty["exercises"] = []
        with self.assertRaises(TrainingError):
            service.save_session(USER, empty)
        backwards = workout(started="2026-12-09T18:00:00", ended="2026-12-09T17:00:00")
        with self.assertRaises(TrainingError):
            service.save_session(USER, backwards)

    def test_users_do_not_see_each_other(self):
        service.save_session(USER, workout())
        self.assertEqual(service.session_list("luis"), [])
        self.assertIsNone(service.session_detail("luis", "s_0000000001"))


class RoutineAndExerciseTest(TempDbTest):
    def test_routine_round_trip(self):
        routine_id = service.save_routine(USER, {"name": "Pierna", "exercises": [
            {"exercise_id": "sentadilla_barra", "rest_s": 120, "sets": [{"weight": 100, "reps": 5}] * 3},
            {"exercise_id": "cinta", "sets": [{"duration_s": 600, "distance_km": 1.5}]},
        ]})
        [r] = service.routine_list(USER)
        self.assertEqual(r["routine_id"], routine_id)
        self.assertEqual(len(r["exercises"][0]["sets"]), 3)
        self.assertEqual(r["exercises"][0]["rest_s"], 120)
        self.assertEqual(r["exercises"][1]["sets"][0]["distance_km"], 1.5)

        service.save_routine(USER, {"name": "Pierna B", "exercises": [
            {"exercise_id": "prensa_piernas", "sets": [{}]}]}, routine_id)
        [r] = service.routine_list(USER)
        self.assertEqual((r["name"], len(r["exercises"])), ("Pierna B", 1))

        repo.delete_routine(USER, routine_id)
        self.assertEqual(service.routine_list(USER), [])

    def test_custom_exercise(self):
        ex = service.create_exercise(USER, "  Remo   en T ", "espalda", "barra", "weight_reps")
        self.assertEqual(ex["name"], "Remo en T")
        self.assertIn(ex["id"], service.exercises(USER))
        self.assertNotIn(ex["id"], service.exercises("luis"))
        with self.assertRaises(TrainingError):
            service.create_exercise(USER, "remo en t", "espalda", "barra", "weight_reps")
        with self.assertRaises(TrainingError):
            service.create_exercise(USER, "Press de banca (barra)", "pecho", "barra", "weight_reps")


class MigrationPlanTest(unittest.TestCase):
    def rows(self):
        rows = []
        # Same workout twice: CSV (English, local 09:13) and API (Spanish, UTC 08:13, winter)
        for name, date in (("Bench Press (Barbell)", "17 Mar 2025, 09:13"),
                           ("Press de Banca (Barra)", "17 Mar 2025, 08:13")):
            for i, (reps, weight) in enumerate(((8, 60), (6, 70))):
                rows.append({"workout": "Push", "date": date, "exercise": name,
                             "set_index": i, "reps": reps, "weight": weight})
        # API-only workout in summer: UTC 16:00 → 18:00 local
        rows.append({"workout": "Pull", "date": "17 Jun 2026, 16:00", "exercise": "Dominada (Asistida)",
                     "set_index": 0, "reps": 10, "weight": 20})
        rows.append({"workout": "Pull", "date": "17 Jun 2026, 16:00", "exercise": "Ejercicio raro",
                     "set_index": 0, "reps": 10, "weight": 5})
        for i, r in enumerate(rows):
            r["rowid"] = i
        return rows

    def test_dedupes_and_fixes_times(self):
        sessions, report = plan_migration(self.rows())
        self.assertEqual(report["duplicates_removed"], 1)
        self.assertEqual(report["conflicts"], 0)
        self.assertEqual(len(sessions), 2)
        push, pull = sessions
        self.assertEqual(push["started_at"].isoformat(), "2025-03-17T09:13:00")
        self.assertFalse(push["from_api"])
        self.assertEqual([s["exercise_id"] for s in push["sets"]], ["press_banca_barra"] * 2)
        self.assertEqual(pull["started_at"].isoformat(), "2026-06-17T18:00:00")
        self.assertEqual(report["unknown_names"], ["Ejercicio raro"])

    def test_api_session_with_an_untranslated_english_name_is_still_utc(self):
        rows = [{"workout": "Pull", "date": "29 Jul 2026, 14:35", "exercise": name, "set_index": 0,
                 "reps": 10, "weight": 10, "rowid": i}
                for i, name in enumerate(("Jalón al Pecho (Cable)", "Seated Incline Hammer Curl (Dumbbell)"))]
        [session], _ = plan_migration(rows)
        self.assertTrue(session["from_api"])
        self.assertEqual(session["started_at"].isoformat(), "2026-07-29T16:35:00")


if __name__ == "__main__":
    unittest.main()
