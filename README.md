<div align="center">

# RuangKu

**Reservasi ruang rapat dan studio kampus, tanpa jadwal bentrok.**

REST API Flask yang bisa di-scale di belakang Nginx, dengan data yang tetap utuh saat kontainernya dihapus.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.1-000000?logo=flask&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-1.27-009639?logo=nginx&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57?logo=sqlite&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

[Mulai cepat](#mulai-cepat) · [Arsitektur](#arsitektur) · [API](#api) · [Benchmark](#benchmark) · [CI/CD](#cicd) · [Tim](#tim) · [Video demo](https://drive.google.com/drive/folders/16whlzacUlkbovXDU_wgJxkAns8FRyxbv?usp=sharing)

<img src="aset/preview_ui_jadwal_timeline.png" alt="Halaman jadwal RuangKu dengan garis waktu harian dan tabel reservasi" width="820">

</div>

## Fitur

- **Anti double-booking.** Pengecekan dan penyimpanan jadwal terjadi dalam satu transaksi, sehingga dua orang tidak bisa memesan slot yang sama walaupun dilayani replika berbeda.
- **Alur persetujuan.** Reservasi berjalan dari menunggu, disetujui, hingga selesai. Slot yang dibatalkan langsung bisa dipesan lagi.
- **Garis waktu harian.** Pemakaian semua ruang terlihat dalam satu layar, lengkap dengan pencarian, filter, dan mode gelap.
- **Horizontal scaling.** Jumlah backend diatur lewat `--scale`, dan setiap respons menyebutkan kontainer yang melayaninya.
- **Tanpa framework frontend.** Hanya HTML, CSS, dan JavaScript.

<details>
<summary>Lihat halaman katalog ruang</summary>
<br>
<img src="aset/preview_ui_ruangku.png" alt="Halaman katalog ruang rapat dan studio" width="820">
</details>

## Mulai cepat

Yang dibutuhkan hanya Docker dengan Compose v2 dan port `8080` yang kosong.

```bash
git clone https://github.com/rapipsiregar/Tugas-Besar-CC.git
cd Tugas-Besar-CC
docker compose up -d --build --scale backend=2
```

Buka <http://localhost:8080>. Enam ruang contoh sudah tersedia.

```bash
docker compose down      # berhenti, data tetap tersimpan
docker compose down -v   # berhenti dan hapus seluruh data
```

## Arsitektur

![Arsitektur multi-container RuangKu](aset/arsitektur_sistem.png)

Hanya Nginx yang membuka port ke host. Nginx menyajikan frontend dan membagi request API secara round robin ke replika `backend` melalui DNS internal Docker di jaringan `app-net`. Semua replika memakai satu database SQLite di named volume `room-reservation-data`.

Beberapa keputusan desain:

| Keputusan | Alasan |
|---|---|
| `BEGIN IMMEDIATE` untuk setiap penulisan | Kunci tulis diambil sebelum cek bentrok, sehingga tidak ada celah antara mengecek dan menyimpan. |
| Mode WAL dengan `synchronous=NORMAL` | Pembaca tidak terhalang penulis, dan commit tidak menunggu `fsync`. Database [aman dari korupsi](https://www.sqlite.org/pragma.html#pragma_synchronous), tetapi transaksi terakhir bisa hilang jika listrik padam. |
| Satu koneksi idle per proses Gunicorn | SQLite melakukan checkpoint dan menghapus WAL [saat koneksi terakhir ditutup](https://www.sqlite.org/wal.html). Koneksi ini mencegahnya terjadi di setiap request. |
| Keep-alive Gunicorn 75 detik | Lebih panjang dari batas idle 60 detik di Nginx, sehingga koneksi tidak diputus dari sisi backend lebih dulu. |

### Model data

![Relasi rooms dan reservations beserta alur status](aset/erd_dan_workflow_reservasi.png)

## API

Semua respons API memuat field `container_id` dan header `X-Handled-By`.

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/health` | Status backend dan database |
| `GET` | `/rooms` | Daftar ruang. Filter: `type`, `status` |
| `POST` | `/rooms` | Tambah ruang |
| `GET` | `/rooms/{id}` | Detail ruang dan jadwal aktifnya |
| `GET` | `/reservations` | Daftar reservasi. Filter: `room_id`, `date`, `status`, `q` |
| `POST` | `/reservations` | Buat reservasi |
| `GET` | `/reservations/{id}` | Detail reservasi |
| `PUT` `PATCH` | `/reservations/{id}` | Ubah jadwal atau status |
| `DELETE` | `/reservations/{id}` | Hapus reservasi |

```bash
curl -X POST http://localhost:8080/reservations \
  -H "Content-Type: application/json" \
  -d '{
    "room_id": 1,
    "booker_name": "Budi",
    "booker_unit": "Himpunan Mahasiswa",
    "purpose": "Rapat mingguan",
    "date": "2030-01-15",
    "start_time": "09:00",
    "end_time": "11:00"
  }'
```

Kirim perintah yang sama sekali lagi, dan API membalas `409` beserta jadwal yang bentrok.

<details>
<summary>Kode status dan aturan validasi</summary>
<br>

| Kode | Arti |
|---|---|
| `200` `201` | Berhasil, atau data berhasil dibuat |
| `400` | Input tidak valid, ruang sedang maintenance, atau perubahan status tidak diizinkan |
| `404` | Data tidak ditemukan |
| `409` | Jadwal bentrok, atau nama ruang sudah dipakai |
| `503` | Database sedang sibuk atau tidak tersedia |

- Tanggal memakai format `YYYY-MM-DD` dan tidak boleh di masa lampau menurut WIB.
- Jam memakai format 24 jam `HH:MM`, dan jam selesai harus setelah jam mulai.
- `room_id` dan `capacity` harus bilangan bulat.
- Perubahan status yang diizinkan: `Pending` → `Confirmed` → `Completed`. `Pending` dan `Confirmed` juga bisa menjadi `Cancelled`.

</details>

## Benchmark

Diuji dengan [Grafana k6](https://grafana.com/docs/k6/latest/) selama 60 detik per skenario, naik bertahap sampai 50 virtual user, dengan campuran operasi baca dan tulis.

| Replika | Throughput | Latency rata-rata | Latency p(95) | Error |
|---:|---:|---:|---:|---:|
| 1 | 1.177,86 req/s | 13,58 ms | 35,95 ms | 0% |
| 2 | 1.550,48 req/s | 6,60 ms | 16,86 ms | 0% |
| 3 | **1.639,37 req/s** | **5,38 ms** | **14,13 ms** | 0% |

![Grafik throughput dan latency untuk 1, 2, dan 3 replika](aset/grafik_k6_perbandingan_replika.png)

Semua skenario memenuhi target p(95) di bawah 300 ms dan error di bawah 1%. Replika kedua memberi kenaikan terbesar, yaitu 31,6%. Replika ketiga hanya menambah 5,7% lagi, kemungkinan karena k6 dan semua kontainer berbagi CPU yang sama, sedangkan SQLite hanya mengizinkan satu penulis pada satu waktu.

Pengujian dilakukan sekali per skenario di laptop Intel Core i5-10300H, jadi hasil di mesin lain akan berbeda. Data mentahnya ada di [`aset/k6_results.json`](aset/k6_results.json).

<details>
<summary>Jalankan sendiri</summary>
<br>

```bash
docker compose up -d --scale backend=3 --wait   # ganti dengan 1, 2, atau 3
docker compose restart nginx

docker run --rm --network tubescc_app-net -v "$PWD/tests:/tests:ro" \
  grafana/k6 run -e BASE_URL=http://nginx /tests/stress_test.js
```

</details>

## Pengujian

**Unit test**

```bash
docker compose exec backend python -m unittest discover -s tests -v
```

**Jadwal bentrok.** Dari 20 pesanan yang dikirim bersamaan, hanya satu yang diterima (`201`) dan sisanya ditolak (`409`):

```bash
bash tests/uji_bentrok.sh
```

**Load balancing.** ID kontainer yang muncul harus bergantian:

```bash
for i in {1..6}; do curl -s -D - -o /dev/null http://localhost:8080/health | grep -i x-handled-by; done
```

**Ketahanan data.** Hapus paksa semua backend, jalankan lagi, dan reservasi tetap ada:

```bash
docker rm -f $(docker compose ps -q backend)
docker compose up -d --scale backend=2 --wait
docker compose restart nginx
curl http://localhost:8080/reservations
```

## CI/CD

![Alur pipeline Jenkins](aset/cicd_pipeline_jenkins.png)

[`Jenkinsfile`](Jenkinsfile) berisi empat stage: checkout, pengecekan sintaks dan konfigurasi, build dan deploy dua replika, lalu health check lewat Nginx. Pipeline berhenti begitu satu stage gagal.

Agar berjalan otomatis setiap push ke `main`, buat job Pipeline dari repositori ini, aktifkan **GitHub hook trigger for GITScm polling**, lalu arahkan webhook GitHub ke `https://<alamat-jenkins>/github-webhook/`. Jalankan Jenkins di port selain `8080`, karena port itu dipakai aplikasi.

## Struktur proyek

```text
├── backend/             REST API Flask, Dockerfile, dan unit test
├── frontend/            HTML, CSS, dan JavaScript
├── tests/               Skrip beban k6 dan uji jadwal bentrok
├── aset/                Diagram, screenshot, dan hasil benchmark
├── docker-compose.yml   Layanan, jaringan, dan volume
├── nginx.conf           Reverse proxy dan load balancer
└── Jenkinsfile          Pipeline CI/CD
```

## Tim

| Nama | NIM | Peran |
|---|---|---|
| Rafhan Mazaya Fathurrahman | 101012300238 | Backend |
| Zahra Talitha Putri | 101012300192 | Frontend |
| Rafif Riqullah Siregar | 101012300320 | Docker, Nginx, dan k6 |
| Clara Novita Fitriani | 101012330008 | Jenkins CI/CD dan dokumentasi |

Tugas Besar UAS Cloud Computing & Containerization, Topik 3: Reservasi Ruang Rapat & Studio.
