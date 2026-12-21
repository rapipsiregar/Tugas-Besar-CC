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
- **Alur Status Workflow:** `Pending` (*Menunggu*) → `Confirmed` (*Disetujui*) → `Completed` (*Selesai*), atau `Cancelled` (*Dibatalkan* dari `Pending`/`Confirmed`, yang otomatis melepas kuncian slot waktu agar jam tersebut dapat dipesan ulang).

### Pratinjau Antarmuka Web (`http://localhost:8080`)

**1. Halaman Katalog Ruang & Studio**
![Halaman Katalog Ruang dan Studio](aset/preview_ui_ruangku.png)

**2. Halaman Jadwal, Garis Waktu Harian & Tabel Reservasi**
![Halaman Garis Waktu Harian dan Tabel Reservasi](aset/preview_ui_jadwal_timeline.png)

### A. Relasi Dua Entitas Data (`rooms` 1 : N `reservations`) & Alur Status

![Diagram Relasi 2 Entitas dan Workflow Reservasi](aset/erd_dan_workflow_reservasi.png)

```mermaid
erDiagram
    ROOMS ||--o{ RESERVATIONS : "memiliki jadwal (room_id)"
    ROOMS {
        int id PK
        string name
        string room_type
        int capacity
        string location
        string facilities
        string status
    }
    RESERVATIONS {
        int id PK
        int room_id FK
        string booker_name
        string booker_unit
        string purpose
        string date
        string start_time
        string end_time
        string status
        string notes
    }
```

### B. Alur Validasi Anti Double-Booking & Perubahan Status (*Workflow*)
```mermaid
flowchart TD
    Req["Pengajuan / Ubah Jadwal\n(POST / PUT /reservations)"] --> Val{"Validasi Input &\nKondisi Ruang Available?"}
    Val -->|"Tidak Valid"| E400["HTTP 400 / 404\nPermintaan Ditolak"]
    Val -->|"Valid"| Lock["Transaksi SQLite BEGIN IMMEDIATE\nCek irisan jam pada ruang & tanggal sama\nuntuk status aktif (Pending / Confirmed)"]
    Lock -->|"Terjadi Irisan Jam"| E409["HTTP 409 Conflict\nDouble Booking Ditolak"]
    Lock -->|"Slot Kosong"| S_Pend["Status: Pending (Menunggu)\nSlot Waktu Terkunci (HTTP 201)"]

    S_Pend -->|"Setujui (PUT)"| S_Conf["Status: Confirmed (Disetujui)\nSlot Waktu Tetap Terkunci"]
    S_Pend -->|"Batalkan (PUT)"| S_Canc["Status: Cancelled (Dibatalkan)\nSlot Waktu Dilepas & Bisa Dipesan Ulang"]
    S_Conf -->|"Tandai Selesai (PUT)"| S_Comp["Status: Completed (Selesai)\nRiwayat Pemakaian Tersimpan"]
    S_Conf -->|"Batalkan (PUT)"| S_Canc
```

---

## 🏗️ 3. Arsitektur Jaringan, Load Balancing & Volume

Seluruh layanan berjalan secara *always-on* di dalam **Custom Bridge Network (`app-net`)** menggunakan **Embedded DNS Docker (`127.0.0.11`)** tanpa *hardcode IP*:

![Diagram Arsitektur Multi-Container](aset/arsitektur_sistem.png)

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
*(Header `X-Handled-By` juga dapat diamati langsung melalui tab **Network → Response Headers** pada Browser DevTools saat berinteraksi di antarmuka web.)*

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

---

## 📈 6. Tabel Hasil Benchmark Grafana k6 (1 vs 2 vs 3 Replika)

Skrip [`tests/stress_test.js`](tests/stress_test.js) dijalankan menggunakan kontainer `grafana/k6:latest` langsung di jaringan internal `tubescc_app-net` (`BASE_URL=http://nginx`) dengan profil *ramp-up* hingga **50 Virtual Users selama 60 detik** (~90% beban baca katalog/jadwal + ~10% transaksi tulis `POST → PUT → DELETE` bebas bentrok). Data lengkap hasil pengukuran tersimpan pada [`aset/k6_results.json`](aset/k6_results.json) dan workbook [`aset/evaluasi_dan_benchmark_k6.xlsx`](aset/evaluasi_dan_benchmark_k6.xlsx).

| Skenario Skala | Replika | Peak VUs | Total Requests | Throughput (RPS) | Avg Latency | p(95) Latency | Error Rate | Container IDs (`X-Handled-By`) | Status SLA (`p95 < 300ms` & `err < 1%`) |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| **Baseline** | `1` | 50 | 62,459 | **1,040.68 req/s** | 17.45 ms | **52.01 ms** | **0.003%** | `c9012b11b701` | **PASS** |
| **Scale-Out (+35.5% RPS)** | `2` | 50 | 84,647 | **1,409.74 req/s** | 8.85 ms | **27.18 ms** | **0.002%** | `c9012b11b701`, `da5e7b4bee71` | **PASS** |
| **Scale-Out (+57.8% RPS)** | `3` | 50 | 98,573 | **1,641.98 req/s** | 5.44 ms | **13.55 ms** | **0.002%** | `5bf42961c288`, `c9012b11b701`, `da5e7b4bee71` | **PASS** |

### Analisis Empiris Horizontal Scaling
- **Peningkatan Throughput:** Penambahan dari **1 → 2 replika** meningkatkan throughput sebesar **+35,5%** (`1.040,68` → `1.409,74 RPS`), dan penambahan ke **3 replika** meningkatkan throughput sebesar **+57,8%** (`1.641,98 RPS`, hampir 98.600 request dalam 60 detik).
- **Penurunan Tail Latency `p(95)`:** Latency `p(95)` turun drastis sebesar **-47,7%** pada 2 replika (`52,01 ms` → `27,18 ms`) dan **-73,9%** pada 3 replika (`13,55 ms`), seluruhnya jauh di bawah batas maksimum **300 ms**.
- **Optimasi Koneksi Upstream:** Penggunaan `zone backend_zone 64k;` menjaga akurasi Round Robin lintas worker Nginx, sedangkan `keepalive 32;` mencegah habisnya *ephemeral TCP source port* (`TIME_WAIT`) saat menangani > 60.000 request/menit sehingga *error rate* terjaga di **`≤ 0,003%`** (target `< 1%`).

![Grafik Perbandingan Empiris Grafana k6 1 vs 2 vs 3 Replika](aset/grafik_k6_perbandingan_replika.png)

---

## 🤖 7. Otomatisasi CI/CD Pipeline Jenkins

Berkas [`Jenkinsfile`](Jenkinsfile) mengimplementasikan 4 stage deklaratif yang dipicu otomatis melalui **GitHub Webhook** dan **Personal Access Token (PAT)** saat `git push` ke branch `main`:
1. **Checkout SCM** — menarik kode sumber terbaru dari GitHub.
2. **Syntax & Integrity Test** — menjalankan `python3 -m py_compile`, `unittest`, dan `docker compose config -q`.
3. **Build & Scale Deploy** — menjalankan `docker compose up -d --build --scale backend=2`.
4. **Health Check Verification** — menguji `curl -f` ke `/health` dan `/rooms` serta memverifikasi header `X-Handled-By`.

![Diagram Alur Otomatisasi CI/CD Jenkins 4 Stages](aset/cicd_pipeline_jenkins.png)

```mermaid
flowchart LR
    GH["GitHub Push (main)\nPAT + Webhook"] --> S1["Stage 1:\nCheckout SCM"]
    S1 --> S2["Stage 2:\nSyntax & Integrity Test"]
    S2 --> S3["Stage 3:\nBuild & Scale Deploy (=2)"]
    S3 --> S4["Stage 4:\nHealth Check (curl -f)"]
```

---

## 📁 8. Struktur Repositori

```text
Tugas-Besar-CC/
├── aset/                     # Gambar pratinjau UI, diagram arsitektur/ERD/CI-CD, grafik & data hasil k6
├── backend/
│   ├── app.py                # REST API Flask + SQLite WAL + Validasi Anti Double-Booking
│   ├── Dockerfile            # Image kontainer backend Python 3.12-slim + Gunicorn
│   ├── requirements.txt      # Dependensi Python (Flask, Gunicorn)
│   └── tests/
│       └── test_api.py       # Unit & integration test REST API
├── frontend/
│   ├── index.html            # Antarmuka web utama (HTML5 Semantik)
│   ├── styles.css            # Tata letak responsif, Garis Waktu Harian & Mode Terang/Gelap
│   └── app.js                # Klien fetch() asinkron
├── tests/
│   └── stress_test.js        # Skrip uji beban kerja Grafana k6
├── nginx.conf                # Konfigurasi Reverse Proxy Layer 7 & Round Robin Upstream
├── docker-compose.yml        # Definisi layanan, jaringan app-net & volume room-reservation-data
├── Jenkinsfile               # Pipeline CI/CD deklaratif 4 Stage
└── README.md                 # Dokumentasi arsitektur, API, instalasi & hasil benchmark k6
```

---

## 📚 9. Referensi Utama

1. Docker Docs — *Compose Networking, Embedded DNS (`127.0.0.11`) & Named Volumes* (<https://docs.docker.com/compose/>)
2. NGINX Admin Guide — *HTTP Load Balancing, Shared Upstream Zone & Reverse Proxy* (<https://docs.nginx.com/nginx/admin-guide/load-balancer/http-load-balancer/>)
3. Pallets Projects & SQLite — *Flask 3.x REST API & SQLite Write-Ahead Logging (WAL)* (<https://www.sqlite.org/wal.html>)
4. Grafana Labs — *Grafana k6 Load Testing Thresholds & Stages* (<https://grafana.com/docs/k6/latest/>)
5. Jenkins Project — *Declarative Pipeline Syntax & GitHub Webhook Integration* (<https://www.jenkins.io/doc/book/pipeline/syntax/>)
