"""Uji TDD distribusi beban Nginx Round Robin via header X-Handled-By dan container_id."""

from collections import Counter
import json
import os
import unittest
import urllib.request

BASE_URL = os.environ.get("BASE_URL", "http://localhost:8080")
EXPECTED_MIN_REPLICAS = int(os.environ.get("EXPECTED_MIN_REPLICAS", "2"))


class NginxLoadBalancerTest(unittest.TestCase):
    def test_round_robin_distribution_across_replicas(self):
        total_requests = EXPECTED_MIN_REPLICAS * 6
        seen_headers: list[str] = []

        for i in range(total_requests):
            endpoint = "/health" if i % 2 == 0 else "/rooms"
            req = urllib.request.Request(f"{BASE_URL}{endpoint}?seq={i}")
            with urllib.request.urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                header_id = resp.headers.get("X-Handled-By") or resp.headers.get("x-handled-by")
                lb_header = resp.headers.get("X-Load-Balancer") or resp.headers.get("x-load-balancer")
                body = json.loads(resp.read().decode("utf-8"))

            self.assertTrue(header_id, "Header X-Handled-By tidak boleh kosong")
            self.assertEqual(lb_header, "nginx-round-robin")
            self.assertEqual(
                header_id,
                body.get("container_id"),
                "Header X-Handled-By harus identik dengan container_id di body JSON",
            )
            seen_headers.append(header_id)

        counts = Counter(seen_headers)
        print(f"\n[LB Distribution] Replicas={len(counts)} Counts={dict(counts)}")
        self.assertGreaterEqual(
            len(counts),
            EXPECTED_MIN_REPLICAS,
            f"Traffic hanya terdistribusi ke {len(counts)} replika ({dict(counts)}), target >= {EXPECTED_MIN_REPLICAS}",
        )
        # Round Robin keseimbangan: tiap replika wajib menerima minimal 4 request dari 6*N request
        for cid, cnt in counts.items():
            self.assertGreaterEqual(
                cnt,
                4,
                f"Distribusi tidak merata untuk kontainer {cid}: hanya {cnt} dari {total_requests} request",
            )


if __name__ == "__main__":
    unittest.main()
