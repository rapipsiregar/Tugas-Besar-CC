"""Orkestrator benchmark empiris Grafana k6 untuk 1, 2, dan 3 replika backend."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
import subprocess
import time
import urllib.request

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ASET_DIR = os.path.join(ROOT_DIR, "aset")
TESTS_DIR = os.path.join(ROOT_DIR, "tests")
BASE_URL = "http://localhost:8080"


def get_compose_network() -> str:
    nginx_id = subprocess.check_output(
        ["docker", "compose", "ps", "-q", "nginx"], cwd=ROOT_DIR, text=True
    ).strip()
    info = json.loads(subprocess.check_output(["docker", "inspect", nginx_id], text=True))[0]
    nets = list(info["NetworkSettings"]["Networks"].keys())
    for n in nets:
        if n.endswith("app-net"):
            return n
    return nets[0]


def wait_and_observe_containers(expected_replicas: int, timeout_sec: int = 25) -> list[str]:
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        seen: set[str] = set()
        try:
            for i in range(expected_replicas * 6):
                with urllib.request.urlopen(f"{BASE_URL}/health?probe={i}", timeout=4) as resp:
                    if resp.status == 200:
                        hdr = resp.headers.get("X-Handled-By") or resp.headers.get("x-handled-by")
                        if hdr:
                            seen.add(hdr)
            if len(seen) == expected_replicas:
                return sorted(seen)
        except Exception:
            pass
        time.sleep(1.5)
    raise RuntimeError(f"Gagal memverifikasi tepat {expected_replicas} replika aktif di belakang Nginx.")


def main() -> None:
    os.makedirs(ASET_DIR, exist_ok=True)
    print("[k6 Benchmark] Menarik image grafana/k6:latest...", flush=True)
    subprocess.check_call(["docker", "pull", "grafana/k6:latest"])

    net_name = get_compose_network()
    print(f"[k6 Benchmark] Menggunakan jaringan Docker: {net_name}", flush=True)

    scenarios: list[dict] = []

    for rep in (1, 2, 3):
        print(f"\n=== Mengatur skala klaster: --scale backend={rep} ===", flush=True)
        subprocess.check_call(
            ["docker", "compose", "up", "-d", "--scale", f"backend={rep}"],
            cwd=ROOT_DIR,
        )
        time.sleep(6)
        containers = wait_and_observe_containers(rep)
        print(f"[Replika={rep}] Kontainer aktif teramati: {containers}", flush=True)

        tmp_name = f"k6_rep_{rep}.json"
        tmp_host_path = os.path.join(ASET_DIR, tmp_name)
        if os.path.exists(tmp_host_path):
            os.remove(tmp_host_path)

        cmd = [
            "docker",
            "run",
            "--rm",
            "--user",
            "root",
            "--network",
            net_name,
            "-v",
            f"{TESTS_DIR}:/tests:ro",
            "-v",
            f"{ASET_DIR}:/aset",
            "grafana/k6:latest",
            "run",
            "-e",
            "BASE_URL=http://nginx",
            "-e",
            f"SUMMARY_JSON=/aset/{tmp_name}",
            "/tests/stress_test.js",
        ]
        subprocess.check_call(cmd, cwd=ROOT_DIR)

        with open(tmp_host_path, "r", encoding="utf-8") as f:
            metrics = json.load(f)
        os.remove(tmp_host_path)

        metrics["replicas"] = rep
        metrics["peak_vus"] = 50
        metrics["duration"] = "60s"
        metrics["observed_containers"] = containers
        scenarios.append(metrics)

    # Kembalikan klaster ke skala standar 2 replika
    print("\n=== Mengembalikan klaster ke skala default (--scale backend=2) ===", flush=True)
    subprocess.check_call(
        ["docker", "compose", "up", "-d", "--scale", "backend=2"],
        cwd=ROOT_DIR,
    )
    time.sleep(6)
    wait_and_observe_containers(2)

    out_path = os.path.join(ASET_DIR, "k6_results.json")
    result_doc = {
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "script": "tests/stress_test.js",
        "network": net_name,
        "scenarios": scenarios,
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result_doc, f, indent=2)
    print(f"\n[k6 Benchmark] Hasil lengkap tersimpan di: {out_path}", flush=True)


if __name__ == "__main__":
    main()
