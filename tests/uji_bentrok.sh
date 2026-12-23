#!/bin/bash
# Kirim 20 pesanan yang sama persis secara bersamaan.
# Hasil yang benar: satu 201 dan 19 kode 409.
# Kalau dijalankan lagi, hapus dulu reservasi "Uji" karena slotnya sudah terisi.
DATA='{"room_id": 2, "booker_name": "Uji", "booker_unit": "QA", "purpose": "Uji bentrok",
       "date": "2030-01-10", "start_time": "09:00", "end_time": "10:00"}'

for i in {1..20}; do
  curl -s -o /dev/null -w "%{http_code}\n" -H "Content-Type: application/json" \
       -d "$DATA" localhost:8080/reservations &
done | sort | uniq -c
