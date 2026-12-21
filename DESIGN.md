# DESIGN.md - RuangKu: Reservasi Ruang Rapat & Studio

## Design Read
Reading this as: aplikasi web operasional penjadwalan ruang rapat dan studio kampus untuk mahasiswa, dosen, dan laboran, dengan gaya utilitarian-editorial arsitektural, dial `ENERGY 2 / RHYTHM 2 / MOTION 1`.

## Dials
- `ENERGY: 2` (Tegas, fungsional, kontras tajam tanpa ornamen kaca/glow)
- `RHYTHM: 2` (Variasi struktur antar bagian: pita katalog ruang penuh di atas, diikuti ruang kerja dua kolom asimetris Formulir + Tabel Jadwal pada layar lebar)
- `MOTION: 1` (Hanya umpan balik fokus/hover dan transisi diskrit notifikasi; tanpa animasi berulang)

## Palet Warna (2 Core + 1 Accent + Netral)
- **Netral Terang:** Kertas hangat `#F4F3EE`, permukaan `#FFFFFF` & `#ECEAE2`, teks `#101828` & `#3D4858`, garis batas `#647080` (kontras >= 5.0:1).
- **Netral Gelap:** Kanvas `#0B121E`, permukaan `#121C2D` & `#1A273D`, teks `#F1F5F9` & `#B8C5D6`, garis batas `#7C8CA3` (kontras >= 4.99:1).
- **Core 1 (Struktur Brand):** Slate-Navy solid `#0F2942` (terang) / `#070E18` (gelap) tanpa gradien.
- **Core 2 (Status Semantik):** Indikator teks + batas kontras tinggi untuk `Pending`, `Confirmed`, `Completed`, dan `Cancelled`.
- **Accent Tunggal:** Deep Campus Teal `#0B645D` (terang, teks putih `7.01:1`) / `#2DD4BF` (gelap, teks `#041E1C` `9.34:1`) khusus untuk aksi utama pengajuan jadwal dan penanda ruang terpilih.

## Alasan Satu Baris (R-31)
- **Warna:** Kertas hangat dan slate-navy solid menjaga keterbacaan tabel jadwal panjang, sementara aksen teal tunggal mengarahkan mata langsung ke tombol pengajuan reservasi.
- **Tata Letak:** Komposisi split dua kolom pada desktop menempatkan formulir tepat di sebelah tabel jadwal agar pemesan dapat memeriksa jam kosong tanpa menggulir bolak-balik.
- **Tipografi:** Sans sistem menjaga kecepatan baca data administratif, sedangkan monospace dipakai berulang sebagai motif identitas pada jam (`HH:MM`) dan ID kontainer (`X-Handled-By`).
- **Spasi & Responsif:** Tiga tahap reflow (`<640px` ponsel, `640-1039px` tablet, `>=1040px` desktop) dengan ukuran kontrol minimal `44x44px` mencegah salah sentuh dan bocornya scroll horizontal.
- **Kartu vs Tabel:** Kartu hanya digunakan untuk katalog ruang fisik yang berdiri sendiri, sedangkan transaksi jadwal menggunakan tabel semantik sticky yang bertransformasi ke tumpukan kartu saat lebar kontainer sempit.
- **Tanpa Ikon/Ilustrasi Dekoratif:** Seluruh aksi dan status disampaikan melalui teks eksplisit agar bebas dari ambiguitas ikon generik maupun emoji.
