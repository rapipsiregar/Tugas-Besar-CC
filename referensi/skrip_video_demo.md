# 🎬 Storyboard & Skrip Video Demo Uji Keandalan (Durasi 6–8 Menit)

Sesuai **Bagian 6 Halaman 5** panduan UAS, video demo **wajib berdurasi 6–8 menit** dan memperlihatkan secara langsung **5 uji keandalan utama**.

---

## ⏱️ Pembagian Waktu & Alur Rekaman

| Menit | Segmen | Apa yang Ditampilkan di Layar | Narasi Kunci |
|---|---|---|---|
| **0:00 – 0:45** | **Pembukaan & Arsitektur** | Tampilkan `README.md`, `docker-compose.yml`, `nginx.conf`, dan hasil `docker compose ps` (menunjukkan `nginx` + `backend` 2 replika + `app-net` + `room-reservation-data`). | Perkenalan anggota tim & NIM, topik **Reservasi Ruang Rapat & Studio**, serta arsitektur multi-container tanpa hardcode IP dan tanpa port host pada backend. |
| **0:45 – 2:30** | **1. Demo Fitur CRUD & Workflow UI** | Buka `http://localhost:8080`. Tunjukkan daftar ruang (`GET /rooms`), buat reservasi baru (`POST /reservations`), coba buat reservasi **jam bentrok** pada ruang & tanggal yang sama hingga muncul penolakan **409 Conflict (Double Booking)**, ubah status (`Pending` → `Confirmed` → `Completed`) & edit jadwal (`PUT`), lalu hapus salah satu data (`DELETE`). | Menjelaskan relasi 2 entitas (`rooms` ↔ `reservations`), validasi input, dan pencegahan *double booking* di sisi API & UI. |
| **2:30 – 3:45** | **2. Pembuktian Nginx Load Balancing (`X-Handled-By`)** | Klik tombol **"Uji Load Balancer (5x Ping)"** di UI, dan jalankan perulangan `curl` / `Invoke-WebRequest` ke `http://localhost:8080/health` di terminal agar terlihat header `X-Handled-By` bergantian antar Container ID replika backend (Round Robin). | Membuktikan Nginx Layer-7 Reverse Proxy mendistribusikan traffic secara merata ke ≥ 2 replika kontainer backend. |
| **3:45 – 5:15** | **3. Live Stress Test `grafana/k6` (1 vs ≥ 2–3 Replika)** | Jalankan `docker run ... grafana/k6 run ...` pada kondisi **1 replika**, lalu scale-out ke **2 atau 3 replika** (`docker compose up -d --scale backend=3`, `docker compose restart nginx`) dan jalankan kembali `k6`. Sorot metrik **RPS**, **p(95) latency (< 300ms)**, dan **error rate (< 1%)**. | Menunjukkan bukti empiris peningkatan Throughput (RPS) dan penurunan latency p(95) saat horizontal scaling aktif. |
| **5:15 – 6:15** | **4. Uji Data Immunity (`docker rm -f`)** | Pastikan ada reservasi unik di UI. Di terminal jalankan `docker rm -f <container_id_backend>` untuk menghapus paksa kontainer backend. Jalankan ulang `docker compose up -d --scale backend=2`. Refresh browser dan buktikan data reservasi tetap utuh! | Membuktikan seluruh data SQLite tersimpan aman pada Docker Named Volume `room-reservation-data` meskipun kontainer dihancurkan. |
| **6:15 – 7:45** | **5. Simulasi CI/CD Jenkins via GitHub Webhook** | Buka dashboard Jenkins & halaman repo GitHub. Lakukan edit minor di editor (misal update versi/catatan di `README.md` atau `frontend/index.html`), lakukan `git add . && git commit -m "..." && git push origin main`. Tunjukkan Webhook langsung memicu Jenkins Pipeline berjalan melewati **4 Stage** (`Checkout SCM`, `Syntax & Integrity Test`, `Build & Scale Deploy`, `Health Check Verification`) hingga hijau, lalu refresh `http://localhost:8080`. | Membuktikan integrasi otomatis GitHub Webhook + PAT dengan 4-Stage Declarative `Jenkinsfile`. |
| **7:45 – 8:00** | **Penutup** | Tampilkan rangkuman hasil benchmark di `README.md` & aplikasi aktif. | Ucapan penutup dan terima kasih. |

---

## ✅ Checklist Pra-Rekam
- [ ] Docker Desktop menyala dan image sudah di-build sebelumnya (agar waktu rekam tidak habis menunggu `pip install`).
- [ ] Jenkins aktif di port selain `8080` (misal `8090`), ngrok tunnel aktif, dan GitHub Webhook berstatus centang hijau.
- [ ] Resolusi layar jelas (1080p), ukuran font terminal diperbesar agar header `X-Handled-By` dan output `k6` terbaca jelas.
