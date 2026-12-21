# 📚 Daftar Pustaka & Referensi Teknis

Berikut adalah kumpulan pustaka, dokumentasi resmi, dan referensi standar yang digunakan dalam perancangan, implementasi, pengujian beban, serta otomasi CI/CD proyek **Reservasi Ruang Rapat & Studio** (Tugas Besar UAS Cloud Computing & Containerization).

---

## 1. Dokumen Panduan Akademik
1. **CSO (Dosen Pengampu).** (2026). *Lembar & Panduan Tugas Besar Akhir Semester (UAS): Cloud Computing & Containerization — Cloud-Native Architecture, Load Balancing & CI/CD*. Dokumen lokal: [`uas_assignment_guide_cloud.pdf`](../uas_assignment_guide_cloud.pdf).

## 2. Kontainerisasi, Docker Compose & Networking
2. **Docker Inc.** *Docker Compose File Reference — Services, Networks, and Volumes*. Dokumentasi Resmi Docker. Tersedia di: <https://docs.docker.com/reference/compose-file/>
3. **Docker Inc.** *Networking in Compose & Embedded DNS Server (`127.0.0.11`)*. Dokumentasi Resmi Docker. Tersedia di: <https://docs.docker.com/compose/how-tos/networking/>
4. **Docker Inc.** *Manage data in Docker — Volumes & Data Persistence*. Dokumentasi Resmi Docker. Tersedia di: <https://docs.docker.com/engine/storage/volumes/>
5. **Docker Inc.** *Scale services with Docker Compose (`--scale`)*. Dokumentasi Resmi Docker CLI. Tersedia di: <https://docs.docker.com/reference/cli/docker/compose/up/>

## 3. Nginx Reverse Proxy & Load Balancing
6. **F5 / NGINX, Inc.** *HTTP Load Balancing — Round Robin & `upstream` Directive*. NGINX Admin Guide. Tersedia di: <https://docs.nginx.com/nginx/admin-guide/load-balancer/http-load-balancer/>
7. **F5 / NGINX, Inc.** *NGINX Reverse Proxy (`proxy_pass`, `proxy_set_header`, `proxy_pass_header`)*. NGINX Admin Guide. Tersedia di: <https://docs.nginx.com/nginx/admin-guide/web-server/reverse-proxy/>

## 4. Backend REST API (Python, Flask, Gunicorn, SQLite)
8. **Pallets Projects.** *Flask Web Development Documentation (v3.x)*. Tersedia di: <https://flask.palletsprojects.com/>
9. **Gunicorn.** *Gunicorn — Python WSGI HTTP Server for UNIX (Workers & Threads)*. Tersedia di: <https://docs.gunicorn.org/>
10. **SQLite Consortium.** *Write-Ahead Logging (WAL) & Concurrency Control in SQLite*. Tersedia di: <https://www.sqlite.org/wal.html>
11. **Fielding, R., & Reschke, J. (IETF).** *RFC 9110: HTTP Semantics — Status Codes (200 OK, 201 Created, 400 Bad Request, 404 Not Found, 409 Conflict)*. Tersedia di: <https://httpwg.org/specs/rfc9110.html>

## 5. Frontend Web Modern (HTML5, CSS3, Vanilla JS Fetch API)
12. **MDN Web Docs.** *Using the Fetch API (Asynchronous HTTP Requests in Vanilla JavaScript)*. Mozilla. Tersedia di: <https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch>
13. **MDN Web Docs.** *`<dialog>`: The Dialog element (`showModal()`, Top Layer, Backdrop)*. Mozilla. Tersedia di: <https://developer.mozilla.org/en-US/docs/Web/HTML/Element/dialog>
14. **MDN Web Docs.** *Popover API (`popover="manual"`) & CSS `:user-invalid` Pseudo-class*. Mozilla. Tersedia di: <https://developer.mozilla.org/en-US/docs/Web/API/Popover_API>
15. **W3C WAI.** *Web Content Accessibility Guidelines (WCAG) 2.2 — Forms, Tables & Live Regions*. Tersedia di: <https://www.w3.org/TR/WCAG22/>

## 6. Pengujian Beban & Performa (Grafana k6)
16. **Grafana Labs.** *k6 Documentation — Load & Stress Testing (`stages`, `thresholds`, `checks`, `http`)*. Tersedia di: <https://grafana.com/docs/k6/latest/>
17. **Grafana Labs.** *Running k6 in Docker (`grafana/k6`)*. Tersedia di: <https://grafana.com/docs/k6/latest/set-up/install-k6/#docker>

## 7. Otomatisasi CI/CD (Jenkins & GitHub Webhook)
18. **Jenkins Project.** *Declarative Pipeline Syntax & `Jenkinsfile` Reference*. CloudBees / Linux Foundation. Tersedia di: <https://www.jenkins.io/doc/book/pipeline/syntax/>
19. **GitHub Docs.** *Creating a Personal Access Token (PAT) & Configuring Webhooks for Repositories*. GitHub, Inc. Tersedia di: <https://docs.github.com/en/webhooks>
