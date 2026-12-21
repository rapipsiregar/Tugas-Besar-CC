# Skrip Verifikasi Menyeluruh (Docker Compose, Load Balancing, k6, Data Immunity)
# Jalankan setelah Docker Desktop aktif: .\scripts\verify_all.ps1

$ErrorActionPreference = "Stop"

Write-Host "`n[1/5] Validasi docker-compose.yml..." -ForegroundColor Cyan
docker compose config -q

Write-Host "`n[2/5] Build & jalankan 2 replika backend + Nginx..." -ForegroundColor Cyan
docker compose up -d --build --scale backend=2
docker compose restart nginx
Start-Sleep -Seconds 5
docker compose ps

Write-Host "`n[3/5] Verifikasi Round Robin Header X-Handled-By (6x request)..." -ForegroundColor Cyan
1..6 | ForEach-Object {
    $resp = Invoke-WebRequest -Uri "http://localhost:8080/health" -UseBasicParsing
    Write-Host "  Request #$_ -> X-Handled-By: $($resp.Headers['X-Handled-By'])"
}

Write-Host "`n[4/5] Uji Data Immunity (POST -> docker rm -f -> recreate -> verifikasi)..." -ForegroundColor Cyan
$uniqueBody = @{
    room_id = 1
    booker_name = "Verifikasi Data Immunity"
    booker_unit = "QA Script"
    purpose = "Uji Named Volume"
    date = "2098-12-31"
    start_time = "10:00"
    end_time = "11:00"
} | ConvertTo-Json
$created = Invoke-RestMethod -Uri "http://localhost:8080/reservations" -Method Post -ContentType "application/json" -Body $uniqueBody
$createdId = $created.reservation.id
Write-Host "  Reservasi dibuat dengan ID: $createdId"

$backendContainers = docker compose ps -q backend
docker rm -f $backendContainers | Out-Null
Write-Host "  Kontainer backend dihapus paksa (docker rm -f)."

docker compose up -d --scale backend=2 | Out-Null
docker compose restart nginx | Out-Null
Start-Sleep -Seconds 5

$fetched = Invoke-RestMethod -Uri "http://localhost:8080/reservations/$createdId" -Method Get
Write-Host "  Data tetap aman setelah rebuild! Pemesan: $($fetched.reservation.booker_name)"
Invoke-RestMethod -Uri "http://localhost:8080/reservations/$createdId" -Method Delete | Out-Null

Write-Host "`n[5/5] Menjalankan Stress Test Grafana k6 (1 vs 2 vs 3 Replika)..." -ForegroundColor Cyan
$nginxContainer = docker compose ps -q nginx
$networkName = (docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' $nginxContainer).Trim()

foreach ($n in @(1, 2, 3)) {
    Write-Host "`n--- Skenario k6: $n Replika Backend ---" -ForegroundColor Yellow
    docker compose up -d --scale backend=$n | Out-Null
    docker compose restart nginx | Out-Null
    Start-Sleep -Seconds 5
    docker run --rm --network $networkName -v "${PWD}/tests:/tests" grafana/k6 run -e BASE_URL=http://nginx /tests/stress_test.js
}

Write-Host "`nSeluruh verifikasi selesai!" -ForegroundColor Green
