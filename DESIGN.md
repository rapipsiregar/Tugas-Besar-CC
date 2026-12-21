# DESIGN.md - Spesifikasi Desain Antarmuka & Aksesibilitas (RuangKu)

## Konteks Pengguna & Arah Visual
Aplikasi web operasional penjadwalan ruang rapat dan studio kampus untuk mahasiswa, dosen, dan pengelola laboratorium/studio, dengan pendekatan visual utilitarian-editorial yang mengutamakan keterbacaan tabel padat, kontras WCAG 2.2 Level AA, dan kecepatan pemindaian slot jadwal.

## Prinsip Komposisi & Interaksi
- **Hierarki Visual Tegas:** Permukaan solid berkontras jelas tanpa gradien dekoratif, efek kaca, atau animasi berulang yang mengganggu fokus.
- **Variasi Tata Letak Fungsional:** Pita katalog ruang penuh di bagian atas, diikuti ruang kerja dua kolom asimetris (Formulir Pemesanan di kiri berdampingan dengan Tabel Jadwal di kanan) pada layar desktop.
- **Umpan Balik Terukur:** Transisi hanya digunakan pada indikator fokus `:focus-visible`, status tombol, serta notifikasi ringkas.

## Sistem Palet Warna (WCAG AA Terverifikasi)
- **Mode Terang:** Kanvas `#F4F3EE`, permukaan `#FFFFFF` & `#ECEAE2`, teks `#101828` (`17.75:1`) & `#3D4858` (`7.69:1`), garis batas `#647080` (`5.03:1`).
- **Mode Gelap:** Kanvas `#0B121E`, permukaan `#121C2D` & `#1A273D`, teks `#F1F5F9` (`15.59:1`) & `#B8C5D6` (`8.56:1`), garis batas `#7C8CA3` (`4.99:1`).
- **Warna Struktur Header:** Slate-Navy solid `#0F2942` (terang, `14.83:1`) / `#070E18` (gelap) tanpa gradien.
- **Warna Aksen Utama:** Deep Campus Teal `#0B645D` (terang, `7.01:1`) / `#2DD4BF` (gelap, teks `#041E1C`, `9.34:1`) khusus untuk aksi utama pengajuan jadwal dan penanda ruang terpilih.

## Rasionalitas Keputusan Desain
- **Warna:** Latar hangat dan header navy solid menjaga kenyamanan baca pada daftar jadwal panjang, sedangkan aksen teal tunggal memusatkan perhatian pada aksi pengajuan reservasi.
- **Tata Letak:** Pembagian dua kolom pada layar lebar memungkinkan pemesan memeriksa slot yang sudah terisi sambil mengisi formulir tanpa perlu menggulir halaman berulang kali.
- **Tipografi:** Font sans-serif sistem menjaga keterbacaan teks administratif, dipadukan font monospace khusus untuk data jam (`HH:MM`) dan identifikasi kontainer (`X-Handled-By`).
- **Responsivitas & Ukuran Sentuh:** Tiga tahap tata letak (`<640px` ponsel, `640-1039px` tablet, `>=1040px` desktop) dengan ukuran kontrol interaktif minimal `44x44px` mencegah salah sentuh dan menghilangkan *horizontal overflow*.
- **Kartu vs Tabel:** Komponen kartu hanya digunakan untuk entitas ruang fisik di katalog, sementara data transaksi jadwal ditampilkan dalam tabel semantik *sticky* yang beradaptasi menjadi kartu bertumpuk (`@container`) pada layar sempit.
