# 🛠️ Panduan Instalasi, Pengujian Scale-Out, k6 & Data Immunity

Dokumen ini merangkum langkah operasional untuk menjalankan aplikasi **Reservasi Ruang Rapat & Studio** menggunakan Docker Compose, melakukan *horizontal scaling*, menjalankan *stress test* dengan `grafana/k6`, serta memverifikasi ketahanan data (*Data Immunity*).

---

## 1. Prasyarat Lingkungan

- **Docker Engine / Docker Desktop** aktif dan mendukung `docker compose` (v2+).
- **Port kosong:** `8080` pada host untuk Nginx Load Balancer.
- **Git** & (opsional) **Python 3.10+** untuk menjalankan unit test secara lokal.

---

## 2. Menjalankan Aplikasi (Default 2 Replika)

```powershell
# Masuk ke direktori proyek
cd "C:\z_Siregar\Tubes CC"

# Build image dan jalankan dengan 2 replika backend
docker compose up -d --build --scale backend=2

# Periksa status seluruh kontainer & healthcheck
docker compose ps
```

Akses aplikasi melalui browser:
- **Frontend Web UI:** <http://localhost:8080>
- **API Health Check:** <http://localhost:8080/health>
- **Daftar Ruang & Studio:** <http://localhost:8080/rooms>
- **Daftar Reservasi:** <http://localhost:8080/reservations>

---

## 3. Pembuktian Distribusi Beban Nginx (`X-Handled-By`)

Jalankan 6 permintaan beruntun dan amati header `X-Handled-By` serta field `container_id` yang bergantian antar replika backend (Round Robin):

```powershell
1..6 | ForEach-Object {
  $resp = Invoke-WebRequest -Uri "http://localhost:8080/health" -UseBasicParsing
  Write-Host "Req $_ -> X-Handled-By: $($resp.Headers['X-Handled-By'])"
}
```

Atau dengan `curl`:
```bash
for i in {1..6}; do
  curl -s -D - http://localhost:8080/health -o /dev/null | grep -i X-Handled-By
done
```

---

## 4. Uji Perbandingan Horizontal Scaling (1 vs 2 vs 3 Replika) dengan Grafana k6

> **Catatan Penting:** Setiap kali mengubah jumlah replika dengan `--scale`, jalankan juga `docker compose up -d --scale backend=N --force-recreate nginx` (atau `docker compose restart nginx`) agar Nginx me-resolve ulang seluruh IP replika terbaru dari Embedded DNS Docker (`127.0.0.11`).

### Skenario A: 1 Replika Backend (Baseline)
```powershell
docker compose up -d --build --scale backend=1
docker compose restart nginx
docker run --rm --network host -v "${PWD}/tests:/tests" grafana/k6 run -e BASE_URL=http://host.docker.internal:8080 /tests/stress_test.js
```
*(Jika menjalankan k6 di Windows Docker Desktop, gunakan `http://host.docker.internal:8080` atau jalankan di jaringan Docker Compose langsung:)*
```powershell
$net = (docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' $(docker compose ps -q nginx))
docker run --rm --network $net -v "${PWD}/tests:/tests" grafana/k6 run -e BASE_URL=http://nginx /tests/stress_test.js
```

### Skenario B: 2 Replika Backend
```powershell
docker compose up -d --scale backend=2
docker compose restart nginx
docker run --rm --network $net -v "${PWD}/tests:/tests" grafana/k6 run -e BASE_URL=http://nginx /tests/stress_test.js
```

### Skenario C: 3 Replika Backend
```powershell
docker compose up -d --scale backend=3
docker compose restart nginx
docker run --rm --network $net -v "${PWD}/tests:/tests" grafana/k6 run -e BASE_URL=http://nginx /tests/stress_test.js
```

Catat metrik berikut dari output k6 untuk masing-masing skenario:
- `http_reqs` → **Throughput (RPS)**
- `http_req_duration` (`p(95)`) → **Target `< 300ms`**
- `http_req_failed` → **Target `< 1%`**
- `handled_by_containers` (custom check / summary) → Membuktikan distribusi lintas kontainer.

Masukkan hasilnya ke `README.md` dan `aset/evaluasi_dan_benchmark_k6.xlsx`.

---

## 5. Uji Ketahanan Data (*Data Immunity*)

Membuktikan bahwa seluruh data reservasi di Named Volume `room-reservation-data` **tetap utuh** meskipun semua kontainer backend dihapus paksa:

```powershell
# 1. Buat reservasi uji coba via API (atau lewat UI)
$body = @{
  room_id = 1
  booker_name = "Uji Data Immunity"
  booker_unit = "Lab Cloud"
  purpose = "Verifikasi Named Volume"
  date = "2026-12-28"
  start_time = "13:00"
  end_time = "14:00"
} | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:8080/reservations" -Method Post -ContentType "application/json" -Body $body

# 2. Hapus PAKSA semua kontainer backend
$backendIds = docker compose ps -q backend
docker rm -f $backendIds

# 3. Bangun ulang / jalankan kembali kontainer backend
docker compose up -d --scale backend=2
docker compose restart nginx

# 4. Verifikasi data reservasi MASIH ADA
Invoke-RestMethod -Uri "http://localhost:8080/reservations"
```

---

## 6. Menjalankan Unit Test Backend Secara Lokal

```powershell
py -m unittest discover -s backend/tests -p "test_*.py" -v
```
