import unittest

import pandas as pd

from src.analysis.training_analysis import build_exercise_summary, build_prs, build_weekly_volume


def flat_workouts():
    """Rows as stored in the flat `workouts` table (rebuilt from sessions + sets)."""
    return pd.DataFrame([
        {"workout": "Upper", "date": "01 Jun 2026, 10:00", "exercise": "Press de banca (barra)",
         "set_index": 0, "reps": 10, "weight": 60, "volume": 600},
        {"workout": "Upper", "date": "01 Jun 2026, 10:00", "exercise": "Press de banca (barra)",
         "set_index": 1, "reps": 8, "weight": 70, "volume": 560},
        {"workout": "Lower", "date": "08 Jun 2026, 10:00", "exercise": "Sentadilla (barra)",
         "set_index": 0, "reps": 5, "weight": 100, "volume": 500},
    ])


class TrainingAnalysisTests(unittest.TestCase):
    def test_exercise_summary(self):
        summary = build_exercise_summary(flat_workouts())
        bench = summary[summary["exercise"] == "Press de banca (barra)"].iloc[0]
        self.assertEqual(bench["total_sets"], 2)
        self.assertEqual(bench["max_weight"], 70)
        self.assertEqual(bench["total_volume"], 1160)

    def test_weekly_volume_and_prs(self):
        df = flat_workouts()
        self.assertEqual(len(build_weekly_volume(df)), 2)
        prs = build_prs(df).set_index("exercise")["pr_weight"].to_dict()
        self.assertEqual(prs, {"Press de banca (barra)": 70, "Sentadilla (barra)": 100})


if __name__ == "__main__":
    unittest.main()
