# 🚀 Antrean Task Pengerjaan Berurutan (Mode `/goal` + Workflow TDD)

Dokumen ini menjadi kendali eksekusi bertahap untuk proyek **Topik 3: Reservasi Ruang Rapat & Studio**.

## 🎮 Cara Menjalankan Task
- Ketik **`n`** → Agen mengerjakan **1 task `PENDING` berikutnya** sesuai urutan menggunakan siklus TDD (**Red → Green → Verify/Refactor**) dan **berhenti setelah task tersebut 100% lulus verifikasi**.
- Ketik **`all`** → Agen mengerjakan **seluruh task `PENDING` secara berurutan satu per satu**; tidak akan berpindah ke task berikutnya sebelum seluruh assertion pada task berjalan lulus 100%.

---

## 📌 Status Antrean Task

| Urutan | ID Task | Judul Task | Mode | Status |
|---:|---|---|---|---|
| 0 | `TASK-00` | Fondasi Kode, Aset Diagram/Excel, Referensi, & Identitas 4 Anggota | Baseline | `DONE` |
| 1 | `TASK-01` | TDD Backend API Contract & Edge-Case Hardening | Otomatis | `DONE` |
| 2 | `TASK-02` | TDD Docker Compose Build, Isolasi Jaringan (`app-net`) & Live Stack | Otomatis | `DONE` |
| 3 | `TASK-03` | TDD Pembuktian Nginx Round Robin Load Balancing (`X-Handled-By`) | Otomatis | `DONE` |
| 4 | `TASK-04` | TDD End-to-End Frontend UI & Responsive Browser Check (Playwright) | Otomatis | `DONE` |
| 5 | `TASK-05` | TDD Uji Ketahanan Data (*Data Immunity* `docker rm -f`) | Otomatis | `DONE` |
| 6 | `TASK-06` | TDD Horizontal Scaling & Benchmark Grafana k6 (`1` vs `2` vs `3` Replika) | Otomatis | `DONE` |
| 7 | `TASK-07` | Pembaruan Grafik Empiris k6, Workbook Excel & `README.md` | Otomatis | `DONE` |
| 8 | `TASK-08` | Simulasi 4-Stage `Jenkinsfile`, Git Commit Per Anggota & Verifikasi Push | Otomatis + Auth | `DONE` |
| 9 | `TASK-09` | Audit Final Deliverable, Cheat-Sheet Demo Video 6–8 Menit & Persiapan LMS | Audit Final | `PENDING` |

---

## 📋 Detail Siklus TDD per Task

### `TASK-01` — TDD Backend API Contract & Edge-Case Hardening
- **Status:** `DONE`
- **Red (Tulis Test Dulu):** Tambahkan test edge-case ke `backend/tests/test_api.py` (format tanggal/jam invalid, ruangan berstatus `Maintenance`, `PUT` reschedule bentrok dengan reservasi lain, filter query `q`/`room_id`/`date`/`status`, serta keberadaan `X-Handled-By` & `container_id` di respons error `400`/`404`/`409`).
- **Green:** Perbaiki `backend/app.py` jika ada test baru yang gagal sampai seluruh test lulus.
- **Verify:** `py_compile` + `unittest` lulus 100%.

### `TASK-02` — TDD Docker Compose Build, Isolasi Jaringan (`app-net`) & Live Stack
- **Status:** `DONE`
- **Red:** Buat skrip uji integrasi `tests/test_docker_stack.py` yang menguji `http://localhost:8080/health`, `/rooms`, `/reservations`, isolasi `app-net`, ketiadaan port host pada kontainer `backend`, dan eksistensi volume `room-reservation-data` (dipastikan gagal sebelum kontainer naik).
- **Green:** Jalankan `docker compose up -d --build --scale backend=2` dan `docker compose restart nginx`.
- **Verify:** Jalankan `tests/test_docker_stack.py` hingga lulus 100%.

### `TASK-03` — TDD Pembuktian Nginx Round Robin Load Balancing (`X-Handled-By`)
- **Status:** `DONE`
- **Red:** Buat test/assertion di `tests/test_load_balancer.py` yang mengirim ≥ 12 request beruntun ke `/health` dan `/rooms` melalui `http://localhost:8080` dan mewajibkan minimal 2 `container_id` berbeda pada header `X-Handled-By` & payload JSON.
- **Green & Verify:** Verifikasi rotasi Round Robin stabil dan catat ID kontainer yang teramati.

### `TASK-04` — TDD End-to-End Frontend UI & Responsive Browser Check (Playwright)
- **Status:** `DONE`
- **Red:** Buat & jalankan uji browser Playwright (headless Chromium) terhadap `http://localhost:8080` untuk memverifikasi:
  - Zero `console.error` dan zero uncaught `pageerror`
  - Render katalog ruang, form validasi `:user-invalid`/`aria-invalid`, tambah reservasi, pesan bentrok `409`, transisi `Pending`→`Confirmed`→`Completed`, edit modal `<dialog>`, hapus modal `<dialog>`, tombol **Uji Load Balancer (5x Ping)**
  - Tata letak responsif pada lebar `1440px`, `768px`, dan `390px` (mobile card table)
- **Green & Verify:** Perbaiki UI jika ada kegagalan hingga seluruh assertion Playwright lulus 100%.

### `TASK-05` — TDD Uji Ketahanan Data (*Data Immunity* `docker rm -f`)
- **Status:** `DONE`
- **Red:** Buat & jalankan `tests/test_data_immunity.py` yang menyisipkan reservasi uji unik via API, memaksa hapus seluruh kontainer `backend` dengan `docker rm -f`, lalu membangun ulang `--scale backend=2`.
- **Green & Verify:** Assert data reservasi uji tetap terbaca utuh 100% dari Named Volume `room-reservation-data`, lalu bersihkan data uji.

### `TASK-06` — TDD Horizontal Scaling & Benchmark Grafana k6 (`1` vs `2` vs `3` Replika)
- **Status:** `DONE`
- **Red:** Jalankan `grafana/k6` (`tests/stress_test.js`) secara berurutan pada `--scale backend=1`, `--scale backend=2`, dan `--scale backend=3`, serta simpan metrik output tiap skenario (`aset/k6_results.json`).
- **Green & Verify:** Pastikan seluruh threshold UAS terpenuhi (`p(95) < 300ms`, `error rate < 1%`, `checks > 99%`).

### `TASK-07` — Pembaruan Grafik Empiris k6, Workbook Excel & `README.md`
- **Status:** `DONE`
- **Red:** Cek bahwa tabel k6 di `README.md` dan `aset/evaluasi_dan_benchmark_k6.xlsx` belum berisi hasil pengukuran live.
- **Green:** Perbarui `README.md`, sheet `4_Benchmark_k6` di `aset/evaluasi_dan_benchmark_k6.xlsx` (evaluasi formula `PASS`), dan buat grafik perbandingan empiris `aset/grafik_k6_perbandingan_replika.png` (RPS & p95 latency `1` vs `2` vs `3` replika).
- **Verify:** Baca & inspeksi visual seluruh file hasil pembaruan.

### `TASK-08` — Simulasi 4-Stage `Jenkinsfile`, Git Commit Per Anggota & Verifikasi Push
- **Status:** `DONE`
- **Red:** Uji lokal seluruh 4 tahapan `Jenkinsfile` (Checkout check, `py_compile` + `unittest` + `docker compose config -q`, `up -d --build --scale backend=2`, `curl -f /health & /rooms` + cek `X-Handled-By`) dan periksa status commit Git.
- **Green & Verify:** Susun commit Git terstruktur per peran 4 anggota pada branch `main` (dan push ke `https://github.com/rapipsiregar/Tugas-Besar-CC` bila kredensial Git tersedia di mesin).

### `TASK-09` — Audit Final Deliverable, Cheat-Sheet Demo Video 6–8 Menit & Persiapan LMS
- **Status:** `PENDING`
- **Red & Green:** Audit seluruh 6 komponen rubrik pada `TODO.md` + Halaman 5 PDF, pastikan klaster berada pada kondisi siap demo (`--scale backend=2`), dan siapkan ringkasan perintah siap-copy untuk rekaman video demo 6–8 menit serta langkah klik terakhir di Jenkins/GitHub UI.
