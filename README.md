# 🏢 RuangKu — Sistem Reservasi Ruang Rapat & Studio

**Tugas Besar Akhir Semester (UAS) — Cloud Computing & Containerization**  
**Topik Studi Kasus Terpilih:** Topik 3 — **Reservasi Ruang Rapat & Studio**  
**Repositori GitHub:** <https://github.com/rapipsiregar/Tugas-Besar-CC>

---

## 👥 1. Identitas Kelompok & Pembagian Peran

> **Catatan Kolaborasi Git:** Setiap anggota kelompok memiliki tanggung jawab peran di bawah ini beserta riwayat `git commit` yang relevan pada branch `main`.

| No | Nama Mahasiswa | NIM | Peran Utama | Tanggung Jawab |
|---:|---|---|---|---|
| 1 | **Rafhan Mazaya Fathurrahman** | `101012300238` | **Backend Engineer** | REST API Python Flask, SQLite WAL, relasi `rooms` ↔ `reservations`, validasi anti *double-booking* (`409 Conflict`), `GET /health`, header `X-Handled-By`, unit test |
| 2 | **Zahra Talitha Putri** | `101012300192` | **Frontend Engineer** | Antarmuka web responsif (HTML5, CSS3, Vanilla JS `fetch()` asinkron), katalog ruang, form reservasi, tabel status workflow, modal edit/hapus, telemetri LB |
| 3 | **Rafif Riqullah Siregar** | `101012300320` | **Docker, Nginx & k6 Engineer** | `backend/Dockerfile`, `docker-compose.yml` (`app-net` & Named Volume `room-reservation-data`), `nginx.conf` Round Robin, skrip `tests/stress_test.js` & analisis benchmark k6 |
| 4 | **Clara Novita Fitriani** | `101012330008` | **Jenkins CI/CD & Dokumentasi** | `Jenkinsfile` (4 stages), integrasi GitHub PAT & Webhook, uji *Data Immunity*, `README.md`, aset diagram/referensi, dan video demo 6–8 menit |

---

## 🎯 2. Ringkasan Topik & Alur Bisnis

Aplikasi **RuangKu** menyelesaikan permasalahan pemesanan ruang rapat dan studio secara terpusat dengan **validasi jadwal atomik** guna mencegah bentrok waktu (*double booking*), dilengkapi relasi dua entitas dan alur perubahan status (*workflow*):

- **Relasi 2 Entitas (`1 : N`):**
  1. `rooms`: Katalog ruang rapat & studio (`id`, `name`, `room_type`, `capacity`, `location`, `facilities`, `status`).
  2. `reservations`: Transaksi pemesanan ruang (`id`, `room_id` FK → `rooms.id`, `booker_name`, `booker_unit`, `purpose`, `date`, `start_time`, `end_time`, `status`, `notes`).
- **Validasi Anti Double-Booking:** Menggunakan transaksi SQLite `BEGIN IMMEDIATE` untuk mengecek tumpang tindih waktu (`existing.start_time < new.end_time AND existing.end_time > new.start_time`) pada ruangan dan tanggal yang sama untuk status aktif (`Pending`, `Confirmed`).
- **Alur Status Workflow:** `Pending` → `Confirmed` → `Completed` (atau `Cancelled` dari `Pending`/`Confirmed`, yang otomatis melepas slot waktu agar dapat dipesan ulang).

![Tampilan Antarmuka Web RuangKu](aset/preview_ui_ruangku.png)

![Diagram ERD dan Workflow](aset/erd_dan_workflow_reservasi.png)

---

## 🏗️ 3. Arsitektur Jaringan, Load Balancing & Volume

Seluruh layanan berjalan secara *always-on* di dalam **Custom Bridge Network (`app-net`)** menggunakan **Embedded DNS Docker (`127.0.0.11`)** tanpa *hardcode IP*:

```mermaid
flowchart LR
    Client["Browser / Grafana k6"] -->|"HTTP :8080"| Nginx["Nginx Reverse Proxy\n(:8080:80)\nRound Robin + Static UI"]
    subgraph DockerNet["Docker Custom Bridge Network: app-net"]
        Nginx -->|"X-Handled-By"| B1["backend-1\nFlask + Gunicorn (:5000)"]
        Nginx -->|"X-Handled-By"| B2["backend-2\nFlask + Gunicorn (:5000)"]
        Nginx -->|"X-Handled-By"| BN["backend-N (--scale)\nFlask + Gunicorn (:5000)"]
        B1 --> Vol[("Named Volume:\nroom-reservation-data\n/app/data/reservations.db")]
        B2 --> Vol
        BN --> Vol
    end
```

![Diagram Arsitektur Multi-Container](aset/arsitektur_sistem.png)

---

## 🔌 4. Daftar Endpoint REST API

Setiap respons API menyertakan field JSON `container_id` dan HTTP header **`X-Handled-By`** yang berisi ID kontainer backend penjawab.

| Method | Endpoint | Deskripsi | Kode Status HTTP |
|---|---|---|---|
| `GET` | `/health` | Status kesehatan backend, koneksi SQLite, jumlah data & `container_id` | `200`, `503` |
| `GET` | `/rooms` | Daftar seluruh ruang rapat & studio (mendukung `?type=` & `?status=`) | `200`, `400` |
| `GET` | `/rooms/{id}` | Detail ruangan beserta jadwal aktif mendatang | `200`, `404` |
| `POST` | `/rooms` | Menambahkan data ruang rapat/studio baru | `201`, `400`, `409` |
| `GET` | `/reservations` | Daftar reservasi tergabung nama ruang (`?room_id=`, `?date=`, `?status=`, `?q=`) | `200`, `400` |
| `GET` | `/reservations/{id}` | Detail satu reservasi | `200`, `404` |
| `POST` | `/reservations` | Membuat reservasi baru dengan validasi input & cek *double booking* | `201`, `400`, `404`, `409` |
| `PUT` / `PATCH` | `/reservations/{id}` | Mengubah jadwal (cek bentrok) dan/atau status workflow | `200`, `400`, `404`, `409` |
| `DELETE` | `/reservations/{id}` | Menghapus data reservasi | `200`, `404` |

---

## 🚀 5. Panduan Instalasi & Pengujian Lokal

### A. Menjalankan Klaster Multi-Container (2 Replika)
```bash
git clone https://github.com/rapipsiregar/Tugas-Besar-CC.git
cd Tugas-Besar-CC

docker compose up -d --build --scale backend=2
docker compose ps
```
Akses aplikasi web di **<http://localhost:8080>**.

### B. Pembuktian Distribusi Beban Nginx (`X-Handled-By`)
```bash
for i in {1..6}; do
  curl -s -D - http://localhost:8080/health -o /dev/null | grep -i X-Handled-By
done
```
Atau klik tombol **"Uji Load Balancer (5x Ping)"** langsung di bagian kanan atas antarmuka web.

### C. Uji Ketahanan Data (*Data Immunity*)
```bash
# 1. Hapus paksa seluruh kontainer backend
docker rm -f $(docker compose ps -q backend)

# 2. Jalankan ulang klaster backend
docker compose up -d --scale backend=2
docker compose restart nginx

# 3. Verifikasi data reservasi tetap utuh di Named Volume room-reservation-data
curl -s http://localhost:8080/reservations
```

### D. Menjalankan Stress Test Grafana k6 (`tests/stress_test.js`)
```bash
# Contoh untuk N = 1, 2, atau 3 replika:
docker compose up -d --scale backend=3
docker compose restart nginx

NET_NAME=$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' $(docker compose ps -q nginx))
docker run --rm --network "$NET_NAME" -v "$(pwd)/tests:/tests" grafana/k6 run -e BASE_URL=http://nginx /tests/stress_test.js
```
*(Di Windows PowerShell, tersedia skrip otomatis [`scripts/verify_all.ps1`](scripts/verify_all.ps1).)*

---

## 📈 6. Tabel Hasil Benchmark Grafana k6 (1 vs 2 vs 3 Replika)

Skrip [`tests/stress_test.js`](tests/stress_test.js) dijalankan menggunakan kontainer `grafana/k6:latest` langsung di jaringan internal `tubescc_app-net` (`BASE_URL=http://nginx`) dengan profil *ramp-up* hingga **50 Virtual Users selama 60 detik** (~90% beban baca katalog/jadwal + ~10% transaksi tulis `POST → PUT → DELETE` bebas bentrok). Data mentah hasil pengukuran tersimpan di [`aset/k6_results.json`](aset/k6_results.json) dan lembar `4_Benchmark_k6` pada [`aset/evaluasi_dan_benchmark_k6.xlsx`](aset/evaluasi_dan_benchmark_k6.xlsx).

| Skenario Skala | Replika | Peak VUs | Total Requests | Throughput (RPS) | Avg Latency | p(95) Latency | Error Rate | Container IDs (`X-Handled-By`) | Status SLA (`p95 < 300ms` & `err < 1%`) |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| **Baseline** | `1` | 50 | 62,459 | **1,040.68 req/s** | 17.45 ms | **52.01 ms** | **0.003%** | `c9012b11b701` | **PASS** |
| **Scale-Out (+35.5% RPS)** | `2` | 50 | 84,647 | **1,409.74 req/s** | 8.85 ms | **27.18 ms** | **0.002%** | `c9012b11b701`, `da5e7b4bee71` | **PASS** |
| **Scale-Out (+57.8% RPS)** | `3` | 50 | 98,573 | **1,641.98 req/s** | 5.44 ms | **13.55 ms** | **0.002%** | `5bf42961c288`, `c9012b11b701`, `da5e7b4bee71` | **PASS** |

### Analisis Empiris Horizontal Scaling
- **Peningkatan Throughput:** Penambahan dari **1 → 2 replika** meningkatkan throughput sebesar **+35,5%** (`1.040,68` → `1.409,74 RPS`), dan penambahan ke **3 replika** meningkatkan throughput sebesar **+57,8%** (`1.641,98 RPS`, hampir 98.600 request dalam 60 detik).
- **Penurunan Tail Latency `p(95)`:** Latency `p(95)` turun drastis sebesar **-47,7%** pada 2 replika (`52,01 ms` → `27,18 ms`) dan **-73,9%** pada 3 replika (`13,55 ms`), seluruhnya jauh di bawah batas maksimum **300 ms**.
- **Optimasi Koneksi Upstream:** Penggunaan `zone backend_zone 64k;` menjaga akurasi Round Robin lintas worker Nginx, sedangkan `keepalive 32;` mencegah habisnya *ephemeral TCP source port* (`TIME_WAIT`) saat menangani > 60.000 request/menit sehingga *error rate* terjaga di **`≤ 0,003%`** (target `< 1%`).

![Perbandingan Empiris Grafana k6 1 vs 2 vs 3 Replika](aset/grafik_k6_perbandingan_replika.png)

![Profil Beban Ramp-Up Virtual Users](aset/grafik_k6_template_dan_target.png)

---

## 🤖 7. Otomatisasi CI/CD Pipeline Jenkins

Berkas [`Jenkinsfile`](Jenkinsfile) mengimplementasikan 4 stage deklaratif yang dipicu otomatis melalui **GitHub Webhook** dan **Personal Access Token (PAT)** saat `git push` ke branch `main`:
1. **Checkout SCM** — menarik kode sumber terbaru dari GitHub.
2. **Syntax & Integrity Test** — menjalankan `python3 -m py_compile`, `unittest`, dan `docker compose config -q`.
3. **Build & Scale Deploy** — menjalankan `docker compose up -d --build --scale backend=2`.
4. **Health Check Verification** — menguji `curl -f` ke `/health` dan `/rooms` serta memverifikasi header `X-Handled-By`.

![Alur CI/CD Pipeline Jenkins](aset/cicd_pipeline_jenkins.png)

---

## 📁 8. Struktur Proyek, Aset & Referensi

- [`TODO.md`](TODO.md) & [`TASKS.md`](TASKS.md) — Daftar tugas terstruktur per fase, antrean TDD, dan pemetaan rubrik penilaian (100%).
- [`DESIGN.md`](DESIGN.md) — Dokumen spesifikasi desain antarmuka, palet Mode Terang/Gelap berkontras WCAG AA, dan rasionalitas tata letak.
- [`aset/`](aset/) — Diagram arsitektur, ERD & workflow, diagram CI/CD, grafik rubrik, grafik perbandingan empiris k6 ([`grafik_k6_perbandingan_replika.png`](aset/grafik_k6_perbandingan_replika.png)), [`k6_results.json`](aset/k6_results.json), dan workbook [`evaluasi_dan_benchmark_k6.xlsx`](aset/evaluasi_dan_benchmark_k6.xlsx).
- [`referensi/`](referensi/) — [`daftar_pustaka.md`](referensi/daftar_pustaka.md), [`panduan_instalasi_dan_pengujian.md`](referensi/panduan_instalasi_dan_pengujian.md), [`panduan_jenkins_webhook.md`](referensi/panduan_jenkins_webhook.md), [`skrip_video_demo.md`](referensi/skrip_video_demo.md), dan [`cheat_sheet_demo.md`](referensi/cheat_sheet_demo.md).
- [`backend/`](backend/) — REST API Python Flask, unit tests, dan `Dockerfile`.
- [`frontend/`](frontend/) — Antarmuka web HTML5, CSS3, dan Vanilla JS `fetch()`.
- [`tests/stress_test.js`](tests/stress_test.js) — Skrip stress test Grafana k6.
- [`scripts/verify_all.ps1`](scripts/verify_all.ps1) — Skrip otomasi verifikasi end-to-end di PowerShell.
