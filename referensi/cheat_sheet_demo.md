# ⚡ Cheat-Sheet Perintah Cepat — Rekaman Video Demo (6–8 Menit) & Push GitHub

Gunakan daftar perintah siap-salin ini saat merekam **5 poin uji keandalan wajib** pada video demo UAS.

---

## 0. Push Seluruh Commit ke GitHub
```powershell
cd "C:\z_Siregar\Tubes CC"
git log --oneline
git push -u origin main
```

---

## 1. Demo Fitur CRUD, Workflow & Anti Double-Booking (0:45 – 2:30)
1. Buka browser ke **<http://localhost:8080>**.
2. Klik **Pilih Ruang** pada *Ruang Rapat Utama Garuda*, isi form jadwal (misal `09:00` – `10:30`), klik **Ajukan Reservasi** (`201 Created`).
3. Ajukan kembali di ruang & tanggal yang sama pada jam bertumpukan (`09:30` – `11:00`) → tunjukkan banner merah **Bentrok jadwal (Double Booking) — HTTP 409**.
4. Pada tabel jadwal: klik **Konfirmasi** (`Pending` → `Confirmed`), klik **Edit** (modal `<dialog>`), klik **Selesai** (`Confirmed` → `Completed`), dan coba **Mode Gelap / Terang**.

---

## 2. Pembuktian Distribusi Beban Nginx `X-Handled-By` (2:30 – 3:45)
Klik tombol **Uji Load Balancer (5x Ping)** di kanan atas UI, lalu jalankan di PowerShell:
```powershell
1..6 | ForEach-Object {
  $r = Invoke-WebRequest -Uri "http://localhost:8080/health?demo=$_" -UseBasicParsing
  Write-Host "Req #$_ -> X-Handled-By: $($r.Headers['X-Handled-By'])"
}
```

---

## 3. Live Stress Test `grafana/k6` Saat Scale-Out (3:45 – 5:15)
```powershell
# Scale-out ke 3 replika (Nginx otomatis mendeteksi via resolver 127.0.0.11)
docker compose up -d --scale backend=3
Start-Sleep -Seconds 6
docker compose ps

# Jalankan stress test k6 di jaringan internal app-net
docker run --rm --network tubescc_app-net -v "${PWD}/tests:/tests:ro" grafana/k6:latest run -e BASE_URL=http://nginx /tests/stress_test.js
```

---

## 4. Uji Ketahanan Data / *Data Immunity* (`docker rm -f`) (5:15 – 6:15)
```powershell
# Hapus paksa seluruh kontainer backend yang sedang berjalan
docker rm -f $(docker compose ps -q backend)
docker compose ps

# Bangun kembali 2 replika backend baru
docker compose up -d --scale backend=2
Start-Sleep -Seconds 6
docker compose ps

# Refresh browser http://localhost:8080 -> seluruh data reservasi di volume room-reservation-data tetap utuh!
```

---

## 5. Simulasi Otomatisasi CI/CD Jenkins via GitHub Webhook (6:15 – 7:45)
1. Pastikan Jenkins aktif di port selain `8080` (misal `8090`) dan `ngrok http 8090` terhubung ke GitHub Webhook (`https://<ngrok-domain>/github-webhook/`).
2. Lakukan perubahan kecil, commit, dan push:
```powershell
git commit --allow-empty -m "chore(ci): trigger automated Jenkins 4-stage webhook deployment"
git push origin main
```
3. Tampilkan dashboard Jenkins mengeksekusi otomatis **Stage 1 (`Checkout SCM`) → Stage 2 (`Syntax & Integrity Test`) → Stage 3 (`Build & Scale Deploy`) → Stage 4 (`Health Check Verification`)** hingga hijau.
