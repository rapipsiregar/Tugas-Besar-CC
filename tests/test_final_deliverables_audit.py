"""Audit TDD final seluruh deliverable Tugas Besar UAS (Halaman 5 PDF + TASKS.md + Live Cluster)."""

import json
import os
import unittest
import urllib.request

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

REQUIRED_FILES = [
    "Dockerfile",
    "docker-compose.yml",
    "nginx.conf",
    "Jenkinsfile",
    "README.md",
    "TODO.md",
    "TASKS.md",
    "DESIGN.md",
    "backend/app.py",
    "backend/Dockerfile",
    "backend/requirements.txt",
    "backend/tests/test_api.py",
    "frontend/index.html",
    "frontend/styles.css",
    "frontend/app.js",
    "tests/stress_test.js",
    "aset/arsitektur_sistem.png",
    "aset/erd_dan_workflow_reservasi.png",
    "aset/cicd_pipeline_jenkins.png",
    "aset/grafik_rubrik_penilaian.png",
    "aset/grafik_k6_template_dan_target.png",
    "aset/grafik_k6_perbandingan_replika.png",
    "aset/k6_results.json",
    "aset/evaluasi_dan_benchmark_k6.xlsx",
    "referensi/daftar_pustaka.md",
    "referensi/panduan_instalasi_dan_pengujian.md",
    "referensi/panduan_jenkins_webhook.md",
    "referensi/skrip_video_demo.md",
    "referensi/cheat_sheet_demo.md",
]


class FinalDeliverablesAuditTest(unittest.TestCase):
    def test_01_all_required_files_exist_and_non_empty(self):
        for rel in REQUIRED_FILES:
            full = os.path.join(ROOT_DIR, rel)
            self.assertTrue(os.path.exists(full), f"Deliverable wajib belum ada: {rel}")
            self.assertGreater(os.path.getsize(full), 20, f"Berkas terlalu kosong: {rel}")

    def test_02_all_tasks_marked_done(self):
        tasks_md = os.path.join(ROOT_DIR, "TASKS.md")
        with open(tasks_md, "r", encoding="utf-8") as f:
            text = f.read()
        self.assertNotIn("| `PENDING` |", text, "Masih ada baris task berstatus PENDING di TASKS.md")
        self.assertNotIn("**Status:** `PENDING`", text, "Masih ada seksi detail berstatus PENDING di TASKS.md")

    def test_03_live_cluster_clean_and_ready_for_demo(self):
        with urllib.request.urlopen("http://localhost:8080/reservations", timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            body = json.loads(resp.read().decode("utf-8"))

        leftover_k6 = [
            r for r in body.get("reservations", [])
            if str(r.get("booker_name", "")).startswith("k6-user-")
        ]
        self.assertEqual(
            leftover_k6,
            [],
            f"Masih terdapat {len(leftover_k6)} data residu stress test k6 di database live",
        )


if __name__ == "__main__":
    unittest.main()
