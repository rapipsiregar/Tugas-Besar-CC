"""Verifikasi TDD hasil benchmark empiris Grafana k6 (1 vs 2 vs 3 Replika)."""

import json
import os
import unittest

RESULTS_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "aset", "k6_results.json")
)


class K6BenchmarkResultsTest(unittest.TestCase):
    def test_all_three_scaling_scenarios_meet_sla_thresholds(self):
        self.assertTrue(
            os.path.exists(RESULTS_PATH),
            f"Berkas hasil benchmark belum ada: {RESULTS_PATH}",
        )
        with open(RESULTS_PATH, "r", encoding="utf-8") as f:
            payload = json.load(f)

        scenarios = payload.get("scenarios", [])
        self.assertEqual(
            [s.get("replicas") for s in scenarios],
            [1, 2, 3],
            "Harus memuat hasil pengujian berurutan untuk 1, 2, dan 3 replika",
        )

        for item in scenarios:
            rep = item["replicas"]
            self.assertGreater(item["total_requests"], 500, f"Total request terlalu rendah pada {rep} replika")
            self.assertGreater(item["rps"], 10.0, f"RPS tidak valid pada {rep} replika")
            self.assertLess(
                item["p95_ms"],
                300.0,
                f"p(95) latency pada {rep} replika ({item['p95_ms']} ms) melebihi target 300 ms",
            )
            self.assertLess(
                item["error_rate"],
                0.01,
                f"Error rate pada {rep} replika ({item['error_rate']}) melebihi target 1%",
            )
            self.assertGreater(
                item["checks_rate"],
                0.99,
                f"Checks rate pada {rep} replika ({item['checks_rate']}) kurang dari 99%",
            )
            self.assertEqual(
                len(item.get("observed_containers", [])),
                rep,
                f"Jumlah kontainer teramati ({item.get('observed_containers')}) tidak sama dengan skala {rep}",
            )


if __name__ == "__main__":
    unittest.main()
