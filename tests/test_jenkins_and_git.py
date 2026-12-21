"""Uji TDD kontrak 4-Stage Jenkinsfile, simulasi health-check CI/CD, dan riwayat Git branch main."""

import os
import subprocess
import unittest
import urllib.request

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
JENKINSFILE_PATH = os.path.join(ROOT_DIR, "Jenkinsfile")


class JenkinsAndGitContractTest(unittest.TestCase):
    def test_01_jenkinsfile_has_four_required_stages(self):
        self.assertTrue(os.path.exists(JENKINSFILE_PATH))
        with open(JENKINSFILE_PATH, "r", encoding="utf-8") as f:
            content = f.read()

        for stage_name in (
            "stage('Checkout SCM')",
            "stage('Syntax & Integrity Test')",
            "stage('Build & Scale Deploy')",
            "stage('Health Check Verification')",
        ):
            self.assertIn(stage_name, content, f"Stage wajib hilang di Jenkinsfile: {stage_name}")

        self.assertIn("py_compile", content)
        self.assertIn("docker compose config -q", content)
        self.assertIn("--scale backend=", content)
        self.assertIn("curl -fsS", content)

    def test_02_live_stage4_healthcheck_and_round_robin(self):
        seen = set()
        for i in range(6):
            with urllib.request.urlopen(f"http://localhost:8080/health?jenkins={i}", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                hdr = resp.headers.get("X-Handled-By") or resp.headers.get("x-handled-by")
                if hdr:
                    seen.add(hdr)
        self.assertGreaterEqual(len(seen), 2, f"Stage 4 health check harus melihat >= 2 replika: {seen}")

        with urllib.request.urlopen("http://localhost:8080/rooms", timeout=5) as resp:
            self.assertEqual(resp.status, 200)

    def test_03_git_repository_has_modular_commits_on_main(self):
        branch = subprocess.check_output(
            ["git", "branch", "--show-current"], cwd=ROOT_DIR, text=True
        ).strip()
        self.assertEqual(branch, "main")

        commits = subprocess.check_output(
            ["git", "log", "--oneline"], cwd=ROOT_DIR, text=True
        ).strip().splitlines()
        self.assertGreaterEqual(
            len(commits),
            4,
            f"Harus terdapat minimal 4 commit modular pada branch main, ditemukan: {len(commits)}",
        )


if __name__ == "__main__":
    unittest.main()
