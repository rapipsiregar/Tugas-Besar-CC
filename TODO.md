# 📋 To-Do List Terstruktur — Tugas Besar UAS Cloud Computing & Containerization

**Topik Terpilih:** Topik 3 — **Reservasi Ruang Rapat & Studio**  
**Repositori GitHub:** <https://github.com/rapipsiregar/Tugas-Besar-CC>  
**Sumber Panduan:** [`uas_assignment_guide_cloud.pdf`](uas_assignment_guide_cloud.pdf) (Dosen Pengampu: CSO)  
**Target Arsitektur:** Multi-Container Always-On (Nginx Round Robin LB + Frontend Vanilla JS + Scaled Python Backend REST API + Named Volume `room-reservation-data` + Custom Bridge Network `app-net` + Grafana k6 + Jenkins 4-Stage CI/CD)

---

## 📊 Ringkasan Rubrik Penilaian (Total 100%)

| No | Komponen Penilaian | Bobot | Target Indikator Sangat Baik (85–100) | Lokasi Bukti / File |
|---:|---|---:|---|---|
| 1 | **Nginx Load Balancing & Stress Test k6** | **25%** | Nginx membagi traffic ke ≥ 2 replika via `X-Handled-By`; komparasi RPS & p(95) 1 vs N replika via `grafana/k6` | `nginx.conf`, `tests/stress_test.js`, `aset/evaluasi_dan_benchmark_k6.xlsx` |
| 2 | **Arsitektur Compose & Network** | **20%** | Minimal 3 layanan (`nginx`, `backend`, `volume`) terisolasi dalam Custom Bridge Network `app-net` tanpa hardcode IP / bentrok port | `docker-compose.yml`, `aset/arsitektur_sistem.png` |
| 3 | **Backend REST API & Frontend UI** | **20%** | CRUD lengkap (`GET`, `POST`, `PUT`/`PATCH`, `DELETE`), relasi 2 entitas (`rooms` ↔ `reservations`), validasi double booking, status HTTP akurat (`200`, `201`, `400`, `404`, `409`), UI `fetch()` responsif | `backend/app.py`, `frontend/` |
| 4 | **Otomatisasi CI/CD Jenkins** | **15%** | `Jenkinsfile` 4 stage berjalan otomatis via GitHub Webhook + PAT (`Checkout SCM` → `Syntax & Integrity Test` → `Build & Scale Deploy` → `Health Check Verification`) | `Jenkinsfile`, `referensi/panduan_jenkins_webhook.md` |
| 5 | **Persistensi Data (Named Volume)** | **10%** | Data tetap aman di Named Volume `room-reservation-data` meski kontainer backend dihapus paksa (`docker rm -f`) dan dibangun ulang | `docker-compose.yml`, `backend/app.py` (SQLite WAL) |
| 6 | **Dokumentasi & Video Demo** | **10%** | `README.md` lengkap (anggota & NIM, diagram arsitektur, API, tabel k6) + Video Demo 6–8 menit memperlihatkan 5 uji keandalan wajib | `README.md`, `referensi/skrip_video_demo.md` |

---

## ✅ Fase 0 — Tata Kelola Kelompok & Setup Repositori

- [x] Memilih 1 topik unik dari Bagian 4 PDF: **Topik 3: Reservasi Ruang Rapat & Studio**
- [x] Menyiapkan struktur folder proyek (`backend/`, `frontend/`, `tests/`, `aset/`, `referensi/`, `scripts/`)
- [x] Menyiapkan berkas `.gitignore` dan menginisialisasi repositori Git lokal ke remote `https://github.com/rapipsiregar/Tugas-Besar-CC.git`
- [x] Mengisi Nama & NIM 4 anggota kelompok serta pembagian peran (`Backend`, `Frontend`, `Docker/Nginx/k6`, `Jenkins CI/CD`) di `README.md` dan `aset/evaluasi_dan_benchmark_k6.xlsx`
  - **Rafhan Mazaya Fathurrahman** (`101012300238`) — Backend Engineer
  - **Zahra Talitha Putri** (`101012300192`) — Frontend Engineer
  - **Rafif Riqullah Siregar** (`101012300320`) — Docker, Nginx & k6 Engineer
  - **Clara Novita Fitriani** (`101012330008`) — Jenkins CI/CD & Dokumentasi
- [ ] **[Tindakan Mahasiswa]** Memastikan setiap anggota kelompok memiliki riwayat `git commit` yang relevan dan terverifikasi pada branch `main`

---

## ✅ Fase 1 — Aset Visual, Diagram, Grafik, Excel & Referensi

- [x] Membuat folder `aset/` sebagai pusat gambar, diagram arsitektur, grafik, dan tabel Excel
- [x] Membuat diagram arsitektur sistem & jaringan (`aset/arsitektur_sistem.png`)
- [x] Membuat diagram ERD 2 entitas (`rooms` ↔ `reservations`), alur status workflow, & validasi bentrok waktu (`aset/erd_dan_workflow_reservasi.png`)
- [x] Membuat diagram alur CI/CD 4-stage Jenkins + GitHub Webhook (`aset/cicd_pipeline_jenkins.png`)
- [x] Membuat grafik distribusi bobot rubrik penilaian ([`aset/grafik_rubrik_penilaian.png`](aset/grafik_rubrik_penilaian.png))
- [x] Membuat grafik hasil perbandingan empiris uji beban k6 ([`aset/grafik_k6_perbandingan_replika.png`](aset/grafik_k6_perbandingan_replika.png))
- [x] Membuat workbook Excel terstruktur (`aset/evaluasi_dan_benchmark_k6.xlsx`) berisi 5 sheet: Rubrik, To-Do List, Spesifikasi API, Tabel Benchmark k6 (berformula PASS/FAIL), dan Pembagian Tugas Tim
- [x] Membuat folder `referensi/` berisi `daftar_pustaka.md`, `panduan_instalasi_dan_pengujian.md`, `panduan_jenkins_webhook.md`, dan `skrip_video_demo.md`

---

## ✅ Fase 2 — Backend REST API (Python + Flask + SQLite WAL)

- [x] Membuat `backend/app.py` dengan SQLite (`PRAGMA journal_mode=WAL`, `busy_timeout`, transaksi `BEGIN IMMEDIATE`) di `/app/data/reservations.db`
- [x] Mendefinisikan relasi 2 entitas: `rooms` (1) ↔ `reservations` (N) dengan foreign key `room_id`
- [x] Seeding awal 6 data ruang rapat & studio realistis (idempotent) agar `GET /rooms` langsung tersedia
- [x] Mengimplementasikan seluruh endpoint wajib:
  - [x] `GET /health` (status service, DB check, `container_id`)
  - [x] `GET /rooms`, `GET /rooms/{id}`, `POST /rooms`
  - [x] `GET /reservations` (filter `room_id`, `date`, `status`, `q`), `GET /reservations/{id}`
  - [x] `POST /reservations` (validasi input + validasi jadwal anti *double booking* atomik)
  - [x] `PUT /reservations/{id}` & `PATCH /reservations/{id}` (reschedule dengan cek bentrok + transisi status `Pending` → `Confirmed` → `Completed` / `Cancelled`)
  - [x] `DELETE /reservations/{id}`
- [x] Menyertakan `container_id` di payload JSON **dan** header HTTP `X-Handled-By` pada setiap respons API
- [x] Menerapkan kode status HTTP akurat: `200`, `201`, `400`, `404`, `409`
- [x] Membuat unit & integration test lengkap (`backend/tests/test_api.py`) dan menjalankannya hingga lulus 100%
- [x] Membuat `backend/requirements.txt` (Flask + Gunicorn) dan `backend/Dockerfile`

---

## ✅ Fase 3 — Frontend UI (HTML, CSS, Vanilla JS `fetch()`)

- [x] Mengikuti standar HTML5 semantik & aksesibilitas WCAG 2.2 (native `<dialog>`, tabel responsif `@container`, `<form>` + `:user-invalid`, serta notifikasi `popover="manual"`)
- [x] Menampilkan panel telemetri Live Load Balancer (`X-Handled-By` Container ID + tombol **Uji Load Balancer 5x Ping**)
- [x] Menampilkan katalog Ruang Rapat & Studio (`GET /rooms`) dengan filter tipe dan pemilihan ruang cepat
- [x] Membuat formulir reservasi baru (`POST /reservations`) dengan validasi klien, feedback bentrok jadwal (HTTP 409), dan indikator status
- [x] Membuat tabel daftar reservasi responsif (`GET /reservations`) dengan pencarian/filter, tombol aksi workflow (`Konfirmasi`, `Selesai`, `Batalkan`), modal edit jadwal (`PUT`), dan modal konfirmasi hapus (`DELETE`)
- [x] Memastikan tidak ada framework JS berat (murni HTML5 + CSS3 + Vanilla JS `fetch()` asinkron)

---

## ✅ Fase 4 — Docker Compose, Nginx Load Balancer & Isolasi Jaringan

- [x] Membuat `nginx.conf` dengan blok `upstream backend_cluster` (Round Robin ke `backend:5000`), reverse proxy untuk `/health`, `/rooms`, `/reservations`, `/api/*`, penyajian static `frontend/`, serta penerusan header `X-Handled-By`
- [x] Membuat `docker-compose.yml` dengan:
  - [x] Layanan `nginx` (`8080:80`)
  - [x] Layanan `backend` (tanpa host `ports:`, hanya `expose: ["5000"]` agar siap `--scale backend=N`)
  - [x] Custom Bridge Network `app-net` (`driver: bridge`)
  - [x] Named Volume `room-reservation-data` (`volumes: room-reservation-data:`)
- [x] Menjalankan verifikasi build & scale: `docker compose up -d --build --scale backend=2` serta memverifikasi isolasi `app-net`, persistensi `room-reservation-data`, dan rotasi `X-Handled-By`

---

## ✅ Fase 5 — Horizontal Scaling & Stress Test (Grafana k6)

- [x] Membuat skrip `tests/stress_test.js` untuk `grafana/k6` dengan skenario ramp-up Virtual Users dan thresholds (`p(95) < 300ms`, `http_req_failed < 1%`) serta pelacakan distribusi kontainer `X-Handled-By`
- [x] Membuat skrip otomasi `scripts/verify_all.ps1` untuk menjalankan skenario uji **1 replika vs 2 replika vs 3 replika** dan uji **Data Immunity (`docker rm -f`)**
- [x] Menjalankan k6 untuk 1 replika (`1.040,68 RPS`, `p95=52,01 ms`), 2 replika (`1.409,74 RPS`, `p95=27,18 ms`), dan 3 replika (`1.641,98 RPS`, `p95=13,55 ms`); hasil tercatat di `README.md`, `aset/k6_results.json`, `aset/evaluasi_dan_benchmark_k6.xlsx`, dan `aset/grafik_k6_perbandingan_replika.png`

---

## ✅ Fase 6 — Otomatisasi CI/CD Pipeline (Jenkins & GitHub)

- [x] Membuat berkas deklaratif `Jenkinsfile` dengan 4 Stage wajib:
  1. `Checkout SCM`
  2. `Syntax & Integrity Test` (`py_compile`, `unittest`, `docker compose config -q`)
  3. `Build & Scale Deploy` (`docker compose up -d --build --scale backend=2`)
  4. `Health Check Verification` (`curl -f` ke `/health` & `/rooms` + verifikasi `X-Handled-By`)
- [ ] **[Tindakan Mahasiswa]** Mengonfigurasi Personal Access Token (PAT) GitHub di Jenkins Credentials
- [ ] **[Tindakan Mahasiswa]** Mengaktifkan GitHub Webhook pada repositori menuju endpoint Jenkins (`<jenkins-url>/github-webhook/`) dan menguji trigger otomatis saat `git push` ke `main`

---

## ✅ Fase 7 — Dokumentasi Akhir, Video Demo (6–8 Menit) & Pengumpulan

- [x] Menyusun `README.md` lengkap sesuai daftar luaran Halaman 5 PDF
- [x] Menyusun panduan & storyboard video demo 6–8 menit di `referensi/skrip_video_demo.md`
- [x] Melakukan `git push` seluruh proyek ke `https://github.com/rapipsiregar/Tugas-Besar-CC` (`branch main`)
- [ ] **[Tindakan Mahasiswa]** Merekam Video Demo & Uji Keandalan (6–8 menit) yang memperlihatkan secara langsung:
  1. Demo fitur CRUD & alur validasi double booking di UI
  2. Pembuktian distribusi beban Nginx via header `X-Handled-By`
  3. Eksekusi *live stress test* `grafana/k6` saat scale-out (1 vs ≥ 2–3 replika)
  4. Uji **Data Immunity** (`docker rm -f` kontainer backend lalu verifikasi data reservasi tetap utuh)
  5. Simulasi **CI/CD** (`git push` → Jenkins otomatis menjalankan 4 stage & men-deploy)
- [ ] **[Tindakan Mahasiswa]** Mengunggah tautan GitHub dan video demo ke LMS sebelum tenggat waktu
