"""Uji TDD Ketahanan Data (Data Immunity) pada Named Volume room-reservation-data.

Skenario:
1. Buat data reservasi unik melalui Nginx (:8080).
2. Hapus paksa seluruh kontainer backend aktif menggunakan `docker rm -f`.
3. Pastikan ID kontainer lama benar-benar hilang.
4. Bangun kembali replika backend (`docker compose up -d --scale backend=2`).
5. Pastikan ID kontainer baru berbeda dari kontainer lama, dan data reservasi tetap utuh 100%.
"""

import json
import os
import subprocess
import time
import unittest
import urllib.error
import urllib.request

BASE_URL = os.environ.get("BASE_URL", "http://localhost:8080")
SKIP_RECREATE = os.environ.get("TEST_SKIP_RECREATE") == "1"


def http_json(method: str, path: str, payload: dict | None = None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        f"{BASE_URL}{path}",
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if data else {},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            return resp.status, body
    except urllib.error.HTTPError as err:
        try:
            raw = err.read().decode("utf-8", errors="replace")
            try:
                body = json.loads(raw)
            except json.JSONDecodeError:
                body = {"raw_error": raw[:200]}
            return err.code, body
        finally:
            err.close()


def get_backend_container_ids() -> list[str]:
    out = subprocess.check_output(
        ["docker", "compose", "ps", "-q", "backend"], text=True
    ).strip()
    return [line.strip() for line in out.splitlines() if line.strip()]


def wait_for_healthy_api(timeout_sec: int = 25) -> None:
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        try:
            status, body = http_json("GET", "/health")
            if status == 200 and body.get("status") == "healthy":
                return
        except Exception:
            pass
        time.sleep(1.0)
    raise TimeoutError("Backend API tidak kembali sehat dalam batas waktu.")


class DataImmunityTest(unittest.TestCase):
    def test_data_survives_forced_backend_container_destruction(self):
        wait_for_healthy_api(15)
        old_ids = set(get_backend_container_ids())
        self.assertGreaterEqual(len(old_ids), 1, "Harus ada kontainer backend sebelum uji rm -f")

        # Cleanup leftover slot if previous RED run left a record
        _, existing_list = http_json("GET", "/reservations?date=2095-11-20")
        for item in existing_list.get("reservations", []):
            http_json("DELETE", f"/reservations/{item['id']}")

        payload = {
            "room_id": 4,
            "booker_name": "Clara Novita Fitriani",
            "booker_unit": "101012330008",
            "purpose": "Verifikasi Data Immunity Named Volume",
            "date": "2095-11-20",
            "start_time": "13:00",
            "end_time": "14:30",
            "notes": "Wajib tetap utuh setelah docker rm -f",
        }
        c_status, c_body = http_json("POST", "/reservations", payload)
        self.assertEqual(c_status, 201)
        res_id = c_body["reservation"]["id"]

        # Force destroy ALL backend containers
        subprocess.check_call(["docker", "rm", "-f", *sorted(old_ids)], stdout=subprocess.DEVNULL)
        self.assertEqual(get_backend_container_ids(), [], "Seluruh kontainer backend harus sudah terhapus")

        if not SKIP_RECREATE:
            subprocess.check_call(
                ["docker", "compose", "up", "-d", "--scale", "backend=2"],
                stdout=subprocess.DEVNULL,
            )
            # Wait for Docker DNS TTL (5s) + Gunicorn startup
            time.sleep(6)
            wait_for_healthy_api(25)

            new_ids = set(get_backend_container_ids())
            self.assertEqual(len(new_ids), 2)
            self.assertTrue(
                old_ids.isdisjoint(new_ids),
                f"Kontainer baru {new_ids} harus berbeda dari kontainer lama {old_ids}",
            )

        # Verify record survived intact in room-reservation-data Named Volume
        g_status, g_body = http_json("GET", f"/reservations/{res_id}")
        self.assertEqual(g_status, 200, f"Gagal membaca data pasca docker rm -f: {g_status} {g_body}")
        survived = g_body["reservation"]
        self.assertEqual(survived["booker_name"], "Clara Novita Fitriani")
        self.assertEqual(survived["purpose"], "Verifikasi Data Immunity Named Volume")
        self.assertEqual(survived["notes"], "Wajib tetap utuh setelah docker rm -f")

        # Cleanup test reservation
        d_status, _ = http_json("DELETE", f"/reservations/{res_id}")
        self.assertEqual(d_status, 200)


if __name__ == "__main__":
    unittest.main()
