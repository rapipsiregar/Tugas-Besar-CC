# ⚙️ Panduan Otomatisasi CI/CD Jenkins & GitHub Webhook

Dokumen ini menjelaskan cara menghubungkan repositori GitHub (`https://github.com/rapipsiregar/Tugas-Besar-CC`) dengan **Jenkins** menggunakan **Personal Access Token (PAT)** dan **GitHub Webhook** agar pipeline pada `Jenkinsfile` berjalan otomatis saat terjadi `git push` ke branch `main`.

---

## 1. Ringkasan 4 Stage pada `Jenkinsfile`

| Stage | Nama Tahapan | Perintah / Aktivitas | Kriteria Lolos |
|---|---|---|---|
| **Stage 1** | `Checkout SCM` | `checkout scm` | Kode terbaru dari branch `main` berhasil ditarik |
| **Stage 2** | `Syntax & Integrity Test` | `python3 -m py_compile backend/app.py`, `python3 -m unittest discover -s backend/tests -p "test_*.py" -v`, `docker compose config -q` | Seluruh uji sintaks, unit test, dan validasi Compose lulus tanpa error |
| **Stage 3** | `Build & Scale Deploy` | `docker compose up -d --build --scale backend=2` + `docker compose restart nginx` | Image terbaru berhasil dibangun dan klaster berjalan dengan 2 replika backend |
| **Stage 4** | `Health Check Verification` | `curl -f http://localhost:8080/health` & `curl -f http://localhost:8080/rooms` serta pengecekan header `X-Handled-By` | Endpoint mengembalikan HTTP 200 dan merespons lewat Nginx Load Balancer |

---

## 2. Langkah Setup Personal Access Token (PAT) di GitHub

1. Buka GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)** (atau Fine-grained token).
2. Klik **Generate new token**:
   - Beri nama misal: `jenkins-tugas-besar-cc`.
   - Centang scope **`repo`** dan **`admin:repo_hook`**.
3. Salin token yang dihasilkan (format `ghp_...`).

---

## 3. Langkah Setup Credentials & Pipeline Job di Jenkins

1. Pastikan Jenkins memiliki akses ke **Docker CLI & Docker Compose** (jika Jenkins berjalan di dalam container, mount `/var/run/docker.sock` atau jalankan Jenkins di host/WSL yang memiliki Docker & Python 3).
2. Buka Jenkins Dashboard → **Manage Jenkins** → **Credentials** → **System** → **Global credentials** → **Add Credentials**:
   - **Kind:** `Username with password`
   - **Username:** username GitHub (`rapipsiregar`)
   - **Password:** PAT GitHub (`ghp_...`)
   - **ID:** `github-pat-token`
3. Buat Job baru: **New Item** → nama misal `Tugas-Besar-CC-Pipeline` → pilih **Pipeline** → klik **OK**.
4. Pada bagian **Build Triggers**:
   - Centang **`GitHub hook trigger for GITScm polling`**.
5. Pada bagian **Pipeline**:
   - **Definition:** `Pipeline script from SCM`
   - **SCM:** `Git`
   - **Repository URL:** `https://github.com/rapipsiregar/Tugas-Besar-CC.git`
   - **Credentials:** pilih `github-pat-token`
   - **Branch Specifier:** `*/main`
   - **Script Path:** `Jenkinsfile`
6. Klik **Save**, lalu uji manual sekali lewat **Build Now** untuk inisialisasi polling/webhook metadata.

---

## 4. Menghubungkan GitHub Webhook (Lokal ke Publik)

Jika Jenkins berjalan di komputer lokal (`http://localhost:8081` atau `:8080` — *pastikan port Jenkins tidak bentrok dengan Nginx `8080`, misal jalankan Jenkins di port `8090`!*):
1. Gunakan tunnel HTTPS seperti **ngrok** atau **Cloudflare Tunnel**:
   ```bash
   ngrok http 8090
   ```
   Salin URL HTTPS publik dari ngrok (misal `https://xxxx-xx-xx.ngrok-free.app`).
2. Buka repositori GitHub `rapipsiregar/Tugas-Besar-CC` → **Settings** → **Webhooks** → **Add webhook**:
   - **Payload URL:** `https://xxxx-xx-xx.ngrok-free.app/github-webhook/` *(jangan lupa garis miring `/` di akhir!)*
   - **Content type:** `application/json`
   - **Which events would you like to trigger this webhook?** pilih `Just the push event`.
   - Centang **Active** → **Add webhook**.
3. Lakukan perubahan kecil lalu `git push origin main`. Jenkins akan otomatis memicu build Pipeline 4 Stage!

---

## 5. Catatan Penting Bentrok Port Jenkins vs Nginx

- Aplikasi Tugas Besar ini menggunakan port **`8080`** untuk Nginx Load Balancer (`8080:80`).
- Jika menjalankan Jenkins secara lokal di mesin yang sama, jalankan Jenkins pada port lain (misalnya **`8090`** atau **`9090`**) agar Stage 3 & Stage 4 (`curl -f http://localhost:8080/health`) tidak bentrok dengan port Jenkins!
