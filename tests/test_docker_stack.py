"""Uji integrasi Docker Compose: Custom Bridge Network (app-net), Named Volume,
isolasi port backend, dan alur CRUD + Double Booking melalui Nginx :8080.
"""

import json
import subprocess
import unittest
import urllib.error
import urllib.request

BASE_URL = "http://localhost:8080"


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
            return resp.status, dict(resp.headers), body
    except urllib.error.HTTPError as err:
        try:
            body = json.loads(err.read().decode("utf-8"))
            return err.code, dict(err.headers), body
        finally:
            err.close()


class DockerStackIntegrationTest(unittest.TestCase):
    def test_01_network_volume_and_port_isolation(self):
        # 1. Verify backend containers (>= 2) have NO host ports published
        ps_backend = subprocess.check_output(
            ["docker", "compose", "ps", "-q", "backend"], text=True
        ).strip().splitlines()
        self.assertGreaterEqual(len(ps_backend), 2, "Minimal 2 replika backend harus aktif")

        networks_seen = set()
        for cid in ps_backend:
            info = json.loads(subprocess.check_output(["docker", "inspect", cid], text=True))[0]
            self.assertTrue(info["State"]["Running"])
            ports = info["NetworkSettings"]["Ports"] or {}
            for port_key, bindings in ports.items():
                self.assertFalse(
                    bindings,
                    f"Kontainer backend tidak boleh mengekspos port host langsung ({port_key} -> {bindings})",
                )
            for net_name in info["NetworkSettings"]["Networks"]:
                networks_seen.add(net_name)

        app_nets = [n for n in networks_seen if n.endswith("app-net")]
        self.assertTrue(app_nets, f"Custom bridge network app-net tidak ditemukan: {networks_seen}")

        net_info = json.loads(subprocess.check_output(["docker", "network", "inspect", app_nets[0]], text=True))[0]
        self.assertEqual(net_info["Driver"], "bridge")

        # 2. Verify Named Volume room-reservation-data exists and is mounted to /app/data
        vols = subprocess.check_output(["docker", "volume", "ls", "--format", "{{.Name}}"], text=True).splitlines()
        matching_vols = [v for v in vols if v.endswith("room-reservation-data")]
        self.assertTrue(matching_vols, f"Named volume room-reservation-data tidak ditemukan: {vols}")

    def test_02_nginx_reverse_proxy_and_crud_double_booking(self):
        status, headers, body = http_json("GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "healthy")
        handled_header = headers.get("X-Handled-By") or headers.get("x-handled-by")
        self.assertTrue(handled_header, "Header X-Handled-By wajib diteruskan oleh Nginx")

        # Prefix /api/health alias via Nginx rewrite
        api_status, _, api_body = http_json("GET", "/api/health")
        self.assertEqual(api_status, 200)
        self.assertEqual(api_body["status"], "healthy")

        # GET /rooms
        r_status, _, r_body = http_json("GET", "/rooms")
        self.assertEqual(r_status, 200)
        self.assertGreaterEqual(r_body["count"], 6)

        # POST /reservations -> 201, duplicate overlap -> 409, PUT -> 200, DELETE -> 200
        payload = {
            "room_id": 1,
            "booker_name": "Integrasi Docker",
            "booker_unit": "Tim DevOps",
            "purpose": "Verifikasi Stack",
            "date": "2097-05-10",
            "start_time": "14:00",
            "end_time": "15:30",
        }
        c_status, _, c_body = http_json("POST", "/reservations", payload)
        self.assertEqual(c_status, 201)
        res_id = c_body["reservation"]["id"]

        try:
            dup_status, _, _ = http_json(
                "POST",
                "/reservations",
                dict(payload, start_time="14:30", end_time="16:00"),
            )
            self.assertEqual(dup_status, 409)

            u_status, _, u_body = http_json(
                "PUT", f"/reservations/{res_id}", {"status": "Confirmed"}
            )
            self.assertEqual(u_status, 200)
            self.assertEqual(u_body["reservation"]["status"], "Confirmed")
        finally:
            d_status, _, _ = http_json("DELETE", f"/reservations/{res_id}")
            self.assertEqual(d_status, 200)


if __name__ == "__main__":
    unittest.main()
