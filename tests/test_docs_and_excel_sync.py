"""Uji TDD sinkronisasi hasil benchmark k6 empiris dengan README.md, Excel, dan grafik PNG."""

import json
import os
import unittest
import openpyxl

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
K6_JSON = os.path.join(ROOT_DIR, "aset", "k6_results.json")
EXCEL_PATH = os.path.join(ROOT_DIR, "aset", "evaluasi_dan_benchmark_k6.xlsx")
CHART_PATH = os.path.join(ROOT_DIR, "aset", "grafik_k6_perbandingan_replika.png")
README_PATH = os.path.join(ROOT_DIR, "README.md")


class DocsAndExcelSyncTest(unittest.TestCase):
    def test_empirical_k6_data_synced_to_readme_excel_and_chart(self):
        with open(K6_JSON, "r", encoding="utf-8") as f:
            scenarios = json.load(f)["scenarios"]

        # 1. Empirical chart image exists
        self.assertTrue(os.path.exists(CHART_PATH), "Grafik perbandingan empiris k6 belum dibuat")
        self.assertGreater(os.path.getsize(CHART_PATH), 50_000, "Ukuran berkas grafik terlalu kecil")

        # 2. README.md contains actual RPS & p95 values and no 'Menunggu uji live'
        with open(README_PATH, "r", encoding="utf-8") as f:
            readme = f.read()
        self.assertNotIn("Menunggu uji live", readme)
        self.assertIn("grafik_k6_perbandingan_replika.png", readme)
        for s in scenarios:
            self.assertIn(f"{s['p95_ms']:.2f}", readme)

        # 3. Excel sheet 4_Benchmark_k6 populated with actual measured values
        wb = openpyxl.load_workbook(EXCEL_PATH, data_only=False)
        ws4 = wb["4_Benchmark_k6"]
        for idx, s in enumerate(scenarios, start=2):
            self.assertAlmostEqual(float(ws4.cell(row=idx, column=5).value), s["rps"], places=2)
            self.assertAlmostEqual(float(ws4.cell(row=idx, column=6).value), s["p95_ms"], places=2)
            self.assertAlmostEqual(float(ws4.cell(row=idx, column=7).value), s["error_rate"], places=6)


if __name__ == "__main__":
    unittest.main()
