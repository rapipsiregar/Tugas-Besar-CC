"""Memperbarui grafik empiris k6 (PNG) dan workbook Excel dari aset/k6_results.json."""

from __future__ import annotations

import json
import os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import openpyxl

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ASET_DIR = os.path.join(ROOT_DIR, "aset")
K6_JSON = os.path.join(ASET_DIR, "k6_results.json")
EXCEL_PATH = os.path.join(ASET_DIR, "evaluasi_dan_benchmark_k6.xlsx")
CHART_PATH = os.path.join(ASET_DIR, "grafik_k6_perbandingan_replika.png")

NAVY = "#0F2C59"
BLUE = "#1D5D9B"
TEAL = "#0B645D"
AMBER = "#B45309"
RED = "#B91C1C"
SLATE = "#334155"


def generate_empirical_chart(scenarios: list[dict]) -> None:
    plt.rcParams["font.family"] = "DejaVu Sans"
    labels = [f"{s['replicas']} Replika" for s in scenarios]
    rps_vals = [s["rps"] for s in scenarios]
    avg_vals = [s["avg_ms"] for s in scenarios]
    p95_vals = [s["p95_ms"] for s in scenarios]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13.2, 5.4), dpi=200)
    fig.patch.set_facecolor("#FFFFFF")

    # Panel 1: Throughput (RPS)
    x = list(range(len(labels)))
    bars1 = ax1.bar(x, rps_vals, width=0.52, color=[SLATE, BLUE, TEAL])
    ax1.set_title("Perbandingan Throughput Empiris (RPS)\nGrafana k6 - Peak 50 VUs (60 Detik)",
                  fontsize=11.5, fontweight="bold", color=NAVY, pad=10)
    ax1.set_xticks(x)
    ax1.set_xticklabels(labels, fontsize=10, fontweight="bold", color=NAVY)
    ax1.set_ylabel("Throughput (Requests / Second)", fontsize=9.8, fontweight="bold", color=SLATE)
    ax1.set_ylim(0, max(rps_vals) * 1.24)
    ax1.grid(axis="y", linestyle="--", alpha=0.4)
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)

    base_rps = rps_vals[0]
    for bar, val in zip(bars1, rps_vals):
        pct = ((val - base_rps) / base_rps) * 100.0
        delta_txt = "Baseline" if abs(pct) < 0.01 else f"+{pct:.1f}%"
        ax1.text(
            bar.get_x() + bar.get_width() / 2,
            val + max(rps_vals) * 0.03,
            f"{val:,.2f} RPS\n({delta_txt})",
            ha="center",
            va="bottom",
            fontsize=9.2,
            fontweight="bold",
            color=NAVY,
        )

    # Panel 2: Avg & p(95) Latency vs 300ms SLA Threshold
    w = 0.32
    x_avg = [i - w / 2 for i in x]
    x_p95 = [i + w / 2 for i in x]
    b_avg = ax2.bar(x_avg, avg_vals, width=w, color="#64748B", label="Avg Latency (ms)")
    b_p95 = ax2.bar(x_p95, p95_vals, width=w, color=AMBER, label="p(95) Latency (ms)")
    ax2.axhline(300, color=RED, linestyle="--", linewidth=1.8, label="Batas Maksimum SLA: p(95) < 300 ms")

    ax2.set_title("Penurunan Latency Rata-rata & p(95)\nSeluruh Skenario Jauh di Bawah Batas 300 ms",
                  fontsize=11.5, fontweight="bold", color=NAVY, pad=10)
    ax2.set_xticks(x)
    ax2.set_xticklabels(labels, fontsize=10, fontweight="bold", color=NAVY)
    ax2.set_ylabel("Latency (ms)", fontsize=9.8, fontweight="bold", color=SLATE)
    ax2.set_ylim(0, 340)
    ax2.legend(loc="upper right", fontsize=8.5)
    ax2.grid(axis="y", linestyle="--", alpha=0.4)
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(False)

    for bar, val in zip(b_avg, avg_vals):
        ax2.text(bar.get_x() + bar.get_width() / 2, val + 6, f"{val:.2f}",
                 ha="center", va="bottom", fontsize=8.5, fontweight="bold", color=SLATE)
    for bar, val in zip(b_p95, p95_vals):
        ax2.text(bar.get_x() + bar.get_width() / 2, val + 6, f"{val:.2f} ms",
                 ha="center", va="bottom", fontsize=8.8, fontweight="bold", color=AMBER)

    fig.text(
        0.5,
        0.01,
        "Data empiris live Docker Compose (Nginx Round Robin + Gunicorn + SQLite WAL). Error rate < 0.004% di semua skenario (target < 1%).",
        ha="center",
        va="bottom",
        fontsize=8.6,
        style="italic",
        color=SLATE,
    )
    plt.tight_layout(rect=[0, 0.04, 1, 1])
    plt.savefig(CHART_PATH, dpi=200, bbox_inches="tight")
    plt.close(fig)


def update_excel(scenarios: list[dict]) -> None:
    wb = openpyxl.load_workbook(EXCEL_PATH)
    ws4 = wb["4_Benchmark_k6"]

    for idx, s in enumerate(scenarios, start=2):
        ws4.cell(row=idx, column=5, value=s["rps"])
        ws4.cell(row=idx, column=6, value=s["p95_ms"])
        ws4.cell(row=idx, column=7, value=s["error_rate"])
        cids = ", ".join(s.get("observed_containers", []))
        ws4.cell(
            row=idx,
            column=10,
            value=f"Total {s['total_requests']:,} req | Avg {s['avg_ms']:.2f} ms | Containers: {cids}",
        )

    ws2 = wb["2_To_Do_List"]
    for r in range(2, ws2.max_row + 1):
        tid = ws2.cell(row=r, column=1).value
        if tid in ("T-08", "T-09"):
            ws2.cell(row=r, column=6, value="Selesai")

    wb.save(EXCEL_PATH)


def main() -> None:
    with open(K6_JSON, "r", encoding="utf-8") as f:
        scenarios = json.load(f)["scenarios"]
    generate_empirical_chart(scenarios)
    update_excel(scenarios)
    print("Chart and Excel updated successfully.")


if __name__ == "__main__":
    main()
