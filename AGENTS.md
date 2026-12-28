# AGENTS.md — Pedoman dan catatan pengembangan QR Laundry

Terakhir diperbarui: 27 Desember 2026 (WIB).

## 1. Tujuan dan sumber kerja
- Jadikan aplikasi QR Laundry sebagai sistem kasir dan manajemen laundry online yang stabil untuk owner, admin/kasir, dan pelanggan.
- Repository kerja resmi: `Management-Loundry/Qr_Loundry`, cabang utama `main`.
- Repository asal `donyfar90-cmd/Qr_Loundry` adalah referensi/cadangan. Jangan mengubah, menghapus, atau menyinkronkan paksa repository asal.
- Baseline fork: commit `19f8b6ceb67b6e6dbc526291756a2c08f82385c9`.
- Baca dokumen ini dan README sebelum setiap pekerjaan. Kerjakan satu tahap dan masalah terprioritas sampai selesai; jangan berpindah ke fitur lain tanpa alasan atau persetujuan pemilik.

## 2. Arsitektur yang dipertahankan
| Bagian | Lokasi / teknologi |
|---|---|
| Web pelanggan | `public/index.html` (toko online), `public/laundry.html` (pesanan laundry) |
| Kasir toko online | `public/kasir.html`, `src/toko.js`, `public/common.js` dan `public/toko.css` |
| Dashboard owner, admin, kasir / PWA | `public/admin.html` |
| Backend/API | `src/worker.js` (laundry), `src/toko.js` (toko), Cloudflare Workers |
| Basis data online | Cloudflare D1, binding `DB`; `migrations/`, `schema.sql` |
| APK owner dan customer | `apk/` dan workflow Build APK |
| Deployment | `.github/workflows/deploy.yml`, `wrangler.toml` |
| Notifikasi dan AI opsional | Web Push/VAPID, Gemini, sesuai konfigurasi yang sudah ada |

Fitur yang disebut dalam README: pemesanan, pengelolaan layanan dan status, pengaturan outlet/QR, akun staf, sinkronisasi antarperangkat, ongkir, laporan, pengeluaran, printer thermal Bluetooth pada APK, PWA dan APK pelanggan/owner. Keberadaan kode bukan bukti semua fitur telah lulus pengujian.

## 3. Aturan perubahan
1. Jangan menulis ulang aplikasi dari nol atau menghilangkan fitur, tampilan, API, data, dan fungsi yang telah berhasil tanpa persetujuan pemilik.
2. Utamakan perbaikan kecil yang terarah. Periksa versi terakhir dan diff, gunakan branch pekerjaan/PR untuk perubahan kode berisiko, dan pertahankan baseline untuk rollback.
3. Jangan menghapus, mereset, atau membuat ulang database produksi. Sebelum migrasi, verifikasi target DB, siapkan cadangan, uji secara lokal/staging, dan gunakan migrasi kompatibel dengan data lama.
4. Jangan memasukkan sandi, token Cloudflare, kunci Gemini, VAPID private key, data pelanggan, atau keystore privat ke GitHub; repository saat ini publik.
5. Validasi peran dan otorisasi di server, bukan sekadar menyembunyikan menu. Jangan membuka akses admin tanpa autentikasi di produksi.
6. Pertahankan alur online dan sinkronisasi D1. Jangan menggantinya dengan penyimpanan lokal saja atau mengubah endpoint yang dipakai APK tanpa rencana kompatibilitas.
7. Tahan deployment produksi dan perubahan koneksi Cloudflare sampai target, cadangan, pengujian, dan izin pemilik jelas. Perubahan dokumentasi tidak merupakan izin deploy.
8. Jangan nyatakan fitur selesai jika baru ditulis, belum diuji, atau terhalang akses. Catat bukti uji dan kendala secara jujur.

## 4. Status awal (terverifikasi 27 Desember 2026)
- [x] Fork repository ke organisasi Management-Loundry, dengan kode dan riwayat Git dipertahankan.
- [x] Branch main fork pada saat penyalinan sesuai sumber (baseline di atas).
- [x] Akses GitHub untuk repo baru tersedia.
- [x] Struktur web, backend, APK, migrasi, workflow, dan dokumentasi awal tersedia.
- [ ] Uji semua fitur pada perangkat dan lingkungan uji.
- [ ] Verifikasi koneksi Cloudflare, binding D1, GitHub Actions, variabel `APP_URL`, dan Secrets pada repo baru. Fork tidak otomatis memindahkan konfigurasi deployment atau data produksi.
- [ ] Audit keamanan: `wrangler.toml` saat ini memiliki `BYPASS_LOGIN = "true"`. Periksa penggunaan di backend, amankan autentikasi sebelum produksi, dan uji akses tanpa login. Belum dilakukan perubahan kode.

## 5. Urutan penyelesaian (usulan awal, dapat dikoreksi pemilik)
| Tahap | Fokus dan syarat lulus | Status |
|---|---|---|
| V01 | Inventaris fitur saat ini, audit kode/konfigurasi, baseline pengujian, petakan error yang dilaporkan. | Audit awal selesai; uji integrasi menunggu V02 |
| V02 | Keamanan dan koneksi online: login, role owner/admin/kasir, sesi, D1, binding & Secrets, koneksi repo baru ke Cloudflare tanpa kehilangan data. | Berjalan; D1 baru siap skema, draft perbaikan tersedia, rilis ditahan |
| V03 | Alur transaksi: QR pelanggan, pesanan, layanan/tarif, ongkir, status cucian, pencarian, sinkron antarperangkat, validasi input dan pencegahan duplikasi. | Belum diuji |
| V04 | Operasional kasir: struk/printer thermal Bluetooth, pengeluaran, laporan omzet dan rekonsiliasi; perbaiki fitur yang ada dahulu. | Belum diuji |
| V05 | APK/PWA: build owner/customer, URL tujuan, instalasi dan pembaruan, notifikasi foreground/background sesuai kemampuan platform. | Belum diuji |
| V06 | Penyempurnaan UI responsif, uji regresi, cadangan/rollback, pengujian pengguna, rilis dan panduan pemakaian. | Belum diuji |

V02 adalah pekerjaan selanjutnya setelah audit awal V01. Detail tahap bergantung pada hasil audit dan kebutuhan pemilik; jangan menambah pembayaran, multi-outlet, atau layanan berbayar baru sebelum diminta dan disepakati.

## 6. Checklist pengujian sebelum menyatakan selesai
- [x] `npm run check`, sintaks modul backend/web dan skrip build APK lulus pemeriksaan awal V01.
- [ ] Build dry-run Worker, pengujian integrasi D1 dan UI belum dilakukan.
- [ ] Pengujian lokal/staging menggunakan database terpisah dan data fiktif; tidak menggunakan data pelanggan asli.
- [ ] Pelanggan membuka QR dan membuat pesanan; order muncul di owner/kasir pada perangkat lain.
- [ ] Pengaturan layanan, harga, ongkir, status, dan laporan tetap konsisten. Riwayat lama tidak hilang.
- [ ] Login, logout, sesi dan batas role diuji, termasuk permintaan API tanpa hak akses.
- [ ] Struk dan printer diuji pada perangkat Android/printer sebenarnya bila tersedia.
- [ ] APK owner/customer dapat diunduh, dipasang, dan membuka halaman yang benar; perilaku notifikasi diuji saat aplikasi terbuka dan tertutup.
- [ ] UI diuji di HP dan desktop; pesan error dapat dipahami.
- [ ] Setelah rilis yang diizinkan, cek `/api/health` serta uji fungsi inti; pantau log dan siapkan rollback.

## 7. Catatan setiap sesi pekerjaan
Sebelum mulai, baca catatan terakhir dan pilih target terkecil yang menyelesaikan masalah. Setelah bekerja, tambahkan catatan dengan format berikut (jangan menulis rahasia):

- Tanggal / versi:
- Masalah atau permintaan pemilik:
- Target dan file yang diubah:
- Hasil uji (lulus/gagal/belum dapat diuji, sertakan bukti singkat):
- Commit / PR:
- Status deployment:
- Kendala:
- Pekerjaan berikutnya:

## 8. Riwayat keputusan
### 27 Desember 2026 — Konsolidasi repository dan fokus kerja
- Repository sumber disalin dengan fork ke organisasi Management-Loundry.
- Pengembangan berikutnya dikerjakan pada repo baru, bukan repo asli.
- Dokumen ini ditambahkan sebagai acuan agar pekerjaan konsisten lintas sesi.
- Belum ada perubahan program, migrasi database, konfigurasi akun/Security, atau deployment Cloudflare dalam sesi pembuatan catatan.
- Berikutnya: V01 (inventaris dan audit), dengan perhatian awal pada keamanan login dan kesiapan deployment repo baru.


### 27 Desember 2026 — V01 audit awal dan verifikasi Cloudflare

**Inventaris kode:** aplikasi juga memiliki toko online, produk/kategori, persediaan, keranjang, transaksi kasir toko, pengaturan pengiriman/pembayaran, serta halaman laundry tersendiri. Semua modul harus dipertahankan. README lama tidak sepenuhnya mengikuti struktur terbaru: root adalah toko dan halaman laundry ada di `/laundry.html`. APK customer dan QR admin saat ini membuka root; pastikan pilihan tujuan ini dengan pemilik sebelum mengubahnya.

**Cloudflare:** Worker `qr-loundry` tersedia pada `https://qr-loundry.donyfar90.workers.dev/`. Dashboard Builds saat diperiksa menunjukkan koneksi ke repository sumber `donyfar90-cmd/Qr_Loundry` (branch main), bukan repository kerja `Management-Loundry/Qr_Loundry`. Build otomatis masih aktif; label API token menunjukkan proyek lain dan lingkup izinnya belum terverifikasi. Dashboard production belum menampilkan binding D1 atau runtime variables/secrets. Jangan memicu deploy sebelum koneksi diperbaiki dan keamanan siap. Keberadaan/isi D1 lama belum diverifikasi; jangan membuat pengganti atau memigrasikan target yang belum teridentifikasi.

**Hasil pemeriksaan lokal menggunakan salinan sementara dan data fiktif:**
- LULUS: `npm run check` (worker.js), pemeriksaan Node.js untuk toko.js, common.js, sw.js, semua skrip inline pada empat halaman web, serta `bash -n apk/build.sh`.
- LULUS: empat file migrasi SQL dijalankan pada SQLite in-memory, dijalankan kembali, dan satu pesanan fiktif tetap tersimpan. Ini bukan bukti migrasi produksi atau D1 cloud sudah berhasil.
- Dikonfirmasi pada simulasi handler dengan mock D1: autentikasi terbuka pada mode bypass; ketika bypass false, permintaan tanpa sesi untuk autentikasi/admin laundry/admin toko ditolak (401). Mode bypass harus dinonaktifkan melalui perubahan teruji sebelum rilis.
- Dikonfirmasi: health check baseline belum cukup untuk memverifikasi kesiapan database. Perlu pemeriksaan readiness D1 pada V02.
- BELUM DIUJI: build Wrangler dry-run dengan dependensi asli, seluruh alur transaksi, role/session dengan D1 nyata, build/install APK, printer dan notifikasi. Tidak ada data produksi yang dibaca atau diubah.

**Prioritas V02:**
1. Koneksi repo organisasi dan branch main sudah benar (lihat catatan terbaru); build otomatis nonaktif. Verifikasi token build khusus QR Laundry dengan izin minimum sebelum mengaktifkan kembali.
2. Siapkan perubahan keamanan di branch/PR sebelum merge produksi, nonaktifkan bypass, konfigurasi password owner melalui Secret, uji akun dan role.
3. Pastikan database D1 lama yang benar beserta backup dan binding DB. Verifikasi migrasi aman dan readiness sebelum deploy, hindari perubahan proyek Cafe/Jam Masjid.
4. Setelah deploy yang diizinkan, verifikasi health, D1 dan alur inti; lanjut V03 hanya setelah V02 lulus.

**Perubahan sesi:** hanya catatan AGENTS.md. Tidak ada perubahan program, database, pengaturan Cloudflare, atau deployment. Pekerjaan berikutnya: V02, dimulai dari persiapan keamanan dan pembetulan koneksi repository.


### 27 Desember 2026 — V02 pembetulan koneksi Cloudflare (selesai)
- Dengan izin pemilik, koneksi repository lama diputus dari Worker qr-loundry tanpa menghapus repository atau Worker.
- Cloudflare Workers and Pages diotorisasi hanya untuk Management-Loundry/Qr_Loundry pada organisasi tersebut; verifikasi GitHub Mobile diselesaikan pemilik.
- Dashboard Builds production terverifikasi menunjukkan Management-Loundry/Qr_Loundry, branch main, dan Disable builds aktif. Build otomatis sengaja ditahan sampai keamanan login dan D1 siap.
- Token build baru belum dapat diverifikasi karena pengaturan build tersembunyi ketika dinonaktifkan. Jangan memakai token proyek lain. Runtime variables/secrets dan binding masih kosong.
- Tidak ada perubahan kode, deploy, migrasi, maupun penghapusan database pada sesi ini. Proyek Cafe dan Jam Masjid tidak diubah.
- Berikutnya: persiapan perubahan autentikasi di branch V02, identifikasi D1 lama dan backup, secret owner, validasi token serta pengujian sebelum rilis yang disetujui.


### 27 Desember 2026 — V02 database baru dan draft keamanan
- Dashboard akun Cloudflare untuk Worker QR Laundry menunjukkan 0 database D1. Pemilik mengizinkan membuat database baru yang kosong; riwayat lama tidak dipindahkan.
- D1 `qr-loundry` dibuat dengan lokasi otomatis bawaan Cloudflare. ID baru dicatat di `wrangler.toml` branch V02. Console D1 berhasil menjalankan DDL idempoten dan SELECT verifikasi menunjukkan 11 tabel aplikasi (expenses, orders, push_subs, rate_limits, services, sessions, settings, shop_img, shop_orders, shop_products, users), selain tabel internal Cloudflare. Tidak ada data contoh/akun yang dimasukkan. Ini pembuatan skema langsung; histori migrasi Wrangler belum dicatat, migrasi idempoten aman diuji sebelum diterapkan ke target ini.
- Draft PR #1: https://github.com/Management-Loundry/Qr_Loundry/pull/1 — branch `v02-security-d1`, commit `d66eee0a0957005c491e4d547a300aa6867b9ed4`.
- Perubahan draft: sesi wajib untuk staf, validasi password/role, pembatasan metode perubahan data, pencabutan sesi owner setelah pembaruan password berhasil disinkronkan, readiness API yang mengecek D1/skema/konfigurasi owner, migrasi 0005 untuk toko, dan tes regresi. Workflow CI menambahkan tes V02 dan tidak lagi menyembunyikan kegagalan migrasi/deploy smoke test. Semua modul web dan APK lama dipertahankan.
- Hasil uji lokal: npm run check dan sintaks toko lulus, 9 tes (1 induk + 8 subtes) lulus dengan Node 24, adapter D1 berbasis SQLite in-memory dan stub dependensi Web Push (notifikasi tidak diuji). Semua 8 file perubahan terverifikasi di branch. Belum ada run GitHub Actions untuk branch ini saat diperiksa; Wrangler dry-run dan pengujian Worker D1 langsung masih menunggu.
- **Produksi:** tidak di-merge, tidak deploy, build otomatis tetap nonaktif dan binding DB belum dipasang pada kode produksi lama. Secret owner dan token build khusus perlu konfigurasi aman. Tidak menyimpan password atau token di GitHub.
- Berikutnya: verifikasi CI/dry-run dengan dependensi asli, konfigurasi secret owner, token build minimum untuk Worker QR Laundry, jalankan migrasi melalui jalur rilis yang dipilih, uji staging dan minta izin rilis; baru gunakan binding DB pada kode aman. Jangan ubah proyek Cafe/Jam Masjid.

### 27 Desember 2026 — V02 pengujian runtime dan build lokal lulus
- Draft PR #1 diperbarui pada branch `v02-security-d1`, commit `dfa8050a0b22334f2535d333a1af066d8b94b772`. Tambah `nodejs_compat`, lockfile untuk dependensi yang diuji, dan Node.js minimal 22.19 (CI Worker memakai Node 24 dan npm ci). Workflow APK tidak diubah.
- Instalasi dependensi asli dengan npm ci sukses; npm run check dan seluruh 9 tes V02 lulus. Wrangler 4.177.0 dry-run sukses (12 aset, 69.55 KiB / gzip 19.17 KiB), tidak mengirim deployment.
- Lima migrasi Wrangler berhasil di D1 lokal. Runtime bundle Worker lewat Miniflare dengan D1 lokal berhasil menguji readiness, penolakan akses tanpa sesi, login owner, pembuatan layanan, pesanan pelanggan fiktif, tampilnya pesanan di API owner, dan endpoint toko. Wrangler dev tidak berjalan di sandbox karena uv_interface_addresses; Miniflare langsung dipakai sebagai alternatif lokal. Notifikasi push, APK, integrasi cloud dan UI end-to-end belum diuji. GitHub Actions belum menampilkan run untuk commit ini saat diperiksa.
- D1 cloud baru sudah memiliki 11 tabel tetapi belum menjadi binding produksi; histori migrasi Wrangler cloud belum diterapkan. Secret owner, token build khusus, dan deployment belum dilakukan. Main hanya memperbarui catatan ini; build produksi tetap ditahan.
- Berikutnya: setelah persetujuan rilis eksplisit, siapkan secret owner melalui dashboard (jangan kirim sandi di chat/repo), verifikasi token khusus/jalur deployment tunggal, rilis kode aman dengan binding D1, migrasi dan cek health produksi serta alur pesanan. Lanjut V03 setelah V02 produksi lulus. Proyek lain tetap tidak disentuh.

### 27 Desember 2026 — V02 persetujuan rilis dan persiapan build produksi
- Pemilik menyetujui rilis V02. Draft PR #1 telah di-merge ke main pada `8a044e301d8180a370c8c67b4bcb7ae29da5a9a3`.
- Jalur utama dipilih Cloudflare Workers Builds, workflow GitHub Actions hanya deploy manual melalui workflow_dispatch dengan konfigurasi yang benar agar tidak ada deployment ganda.
- Cloudflare Worker `qr-loundry`: Builds aktif, repo Management-Loundry/Qr_Loundry branch main; build command `npm ci && npm run check && npm run test:v02`, deploy command `npx wrangler deploy`, NODE_VERSION=24, token baru `qr-loundry-build` dipilih dan disimpan oleh dashboard. Token Jam Masjid tidak digunakan/tidak diubah. Cakupan token tidak ditampilkan di formulir Builds.
- Commit catatan ini memicu build main. Deployment aktif masih versi lama saat pengecekan; verifikasi hasil build, D1 binding, health dan set secret owner sebelum menyatakan rilis berhasil. D1 baru memiliki skema 11 tabel, histori migrasi Wrangler cloud belum diverifikasi.

### 27 Desember 2026 — V02 Worker produksi berhasil dideploy, konfigurasi Owner menunggu
- Cloudflare build `53e35a94-f596-4a77-9c3b-4adf5840b35d` sukses pada commit `85981fa3822875a3bf0e9b209233f68b76142296`. Log menunjukkan Node 24.24.0, npm ci, semua 9 tes lulus, Wrangler 4.177.0, 12 aset dibaca, upload berhasil, version `0bc3a6ab-8001-46bc-9448-714da1994a7e`.
- Production Settings menunjukkan D1 binding `DB` ke `qr-loundry` (ID e3daafb9-4539-466a-b219-c5c11d53be2a), dan `BYPASS_LOGIN=false`. Token build `qr-loundry-build` sukses dipakai. Build watch paths mengecualikan AGENTS.md agar catatan tidak memicu rilis ulang.
- Endpoint produksi `https://qr-loundry.donyfar90.workers.dev/api/health` merespons `ok:false, database:true, schema:true, ownerConfigured:false`. Database dan schema online lulus, kesiapan keseluruhan menunggu secret owner. Tidak ada data pelanggan diuji atau dimasukkan. Histori migrasi Wrangler cloud belum dicatat.
- Berikutnya: masukkan `ADMIN_PASSWORD` sebagai Secret melalui dashboard oleh pemilik, verifikasi health semua true, uji login dan endpoint tanpa sesi, lalu mulai V03. Jangan mengirim password dalam chat/GitHub. Tidak mengubah proyek lainnya.

### 27 Desember 2026 — V02 password owner terkonfigurasi dan health produksi lulus
- Pemilik menyimpan ADMIN_PASSWORD secara langsung pada Cloudflare sebagai runtime Secret produksi. Health online memberikan `ok:true, database:true, schema:true, ownerConfigured:true`.
- API `/api/auth/me` dan `/api/admin/services` dari browser tanpa login memberikan `{"error":"unauthorized"}`. Halaman pelanggan `/laundry.html` terbuka (layanan belum diisi); form login `/admin.html` terbuka. Belum menguji login dengan password pemilik maupun transaksi produksi; tidak memasukkan data fiktif ke D1 produksi.
- Berikutnya uji login owner secara aman, tambah layanan/tarif yang sesuai kebutuhan pemilik dan uji alur V03. Pastikan pengaturan outlet/tarif, QR tujuan, status dan sinkronisasi tanpa merusak modul toko. Histori migrasi Wrangler cloud belum direkam.

### 27 Desember 2026 — UI Ocean Blue (uji coba terpisah atas permintaan pemilik)
- Pemilik menyetujui konsep corak biru. Draft PR #2 https://github.com/Management-Loundry/Qr_Loundry/pull/2 pada branch `ui-ocean-blue`, commit `3f385e1a013cb769c1bc8e3c6c9861dd9cb01bee`.
- CSS baru `public/blue-theme.css` dan perubahan visual/warna default empat halaman Owner, laundry, kasir, toko serta manifest. `src/toko.js` hanya nilai default `color`; pengaturan warna yang sudah tersimpan tetap berlaku. Tidak mengubah fungsi, endpoint, autentikasi, DB, transaksi, tujuan QR, APK atau printer. Tidak ada data simulasi ditulis ke cloud.
- Sintaks inline JS 4 halaman, src/toko.js, npm run check, seluruh 9 tes V02, esbuild parse CSS, Wrangler dry-run (13 aset) lulus. Chromium lokal gagal dijalankan karena executable tidak ada sehingga uji visual dan UI interaktif lintas ukuran belum selesai. PR masih draft; rilis produksi belum disetujui. Berikutnya: cek preview read-only jika tersedia dan tinjau tampilan; V03 tetap setelah uji login produksi.

- Pengujian visual lanjutan: Chromium alternatif lokal berhasil; semua 12 kombinasi (4 halaman × 320, 390, 1280 px) lulus tanpa overflow horizontal atau page error. Uji klik menu layanan dan printer Owner, perubahan kuantitas pelanggan serta keranjang toko/kasir berhasil dengan fixture API read-only lokal. Screenshot simulasi disediakan kepada pemilik; tidak ada transaksi real, printer fisik, QR atau hardware APK diuji.
- Preview Cloudflare `77df4ac9-547c-4580-bb8e-8b19b326c3f4` gagal karena wrangler memerlukan konfigurasi `previews`; dashboard preview masih memakai token proyek Jam Masjid dari Previews Base. Build otomatis hanya branch `ui-ocean-blue` dinonaktifkan dan tersimpan; produksi `qr-loundry` tetap normal dan tidak diubah. Jangan menggunakan token lain/DB produksi untuk preview. PR #2 menunggu persetujuan rilis pemilik; screenshot lokal sudah tersedia.

### 27 Desember 2026 — Owner Ocean Blue dan pemisahan aplikasi dari kasir web (rilis)
- Pemilik menyetujui tema biru khusus Owner dan meminta tautan `Buka kasir toko online` dihilangkan dari APK karena menyebabkan kesulitan kembali. Draft PR #2 direvisi sehingga hanya 4 file: `public/admin.html`, `public/owner-blue.css`, `public/kasir.html`, `public/manifest.json`. Perubahan tema pelanggan/toko dari draft sebelumnya dikeluarkan. Commit `5e8c5db07006cfc033b32065a9c8cb3a49cb4003`, merge main `1ce47a809938f1979bb20e71e0604e67599ee535`.
- Owner browser mempertahankan link kasir toko; Owner APK dikenali dari native bridge/Capacitor/User-Agent WebView, tautan tidak ditampilkan, layout lebih kompak. Guard kasir mengembalikan APK ke Owner saat masuk kasir (location.replace), browser biasa tetap bekerja. Tidak mengubah endpoint, data, QR, source APK, printer atau transaksi. Warna branding tersimpan tetap dihormati.
- Lokal: 6 kombinasi web/WebView/NativeBridge pada 320/390/800/1280 px lulus, navigasi layanan/printer, link web terlihat dan link APK tersembunyi, recovery dari kasir di simulasi native, tanpa horizontal overflow/page errors. 9 tes V02, sintaks dan dry-run Wrangler lulus. Fixture read-only; perangkat Android fisik dan printer belum diuji.
- Cloudflare Builds produksi `3509c09e-28da-4e6a-83f1-c78161fad36a`: 9 tes lulus, 4 aset baru/diubah berhasil di-upload, version `bef27e88-95ad-4466-9803-edda560b79fb`. Log memperlihatkan perbedaan metadata nama/migrations_dir D1 dari dashboard, binding tetap DB qr-loundry. Endpoint health setelah rilis semua true (ok, database, schema, ownerConfigured). Halaman login Owner online bertema biru dengan link kasir web terlihat sesuai mode browser. User perlu tutup dan buka ulang APK untuk mengambil web terbaru, tes aktual Android belum dilakukan. V03 pengujian transaksi menyusul setelah verifikasi Owner.


### 27 Desember 2026 — V05 perbaikan Build APK dan publikasi unduhan
- Build APK #1 gagal pada tahap `apk/build.sh` karena repository variable `APP_URL` belum tersedia. Di Settings → Secrets and variables → Actions → Variables, ditambahkan `APP_URL=https://qr-loundry.donyfar90.workers.dev` (alamat Worker produksi yang telah terverifikasi di catatan V02; bukan secret).
- Run #1 dijalankan ulang (attempt 2) untuk commit `c0e1d79ff19f27fad49eeecee0fbb3003681a92f`. GitHub Actions sukses dalam 1m 42s: kompilasi kedua APK, upload artifact `laundry-apk` (ID 17965633867, 10.7 MB ZIP), dan publikasi `apk-latest` berhasil. Bukti: https://github.com/Management-Loundry/Qr_Loundry/actions/runs/52083632837.
- Release `apk-latest` terverifikasi berisi dua aset berstatus uploaded: `laundry-owner.apk` (5.851.748 byte) dan `laundry-customer.apk` (5.851.780 byte). Halaman unduhan: https://github.com/Management-Loundry/Qr_Loundry/releases/tag/apk-latest.
- Tidak ada perubahan kode aplikasi, jalur APK lama (/admin.html untuk owner, / untuk customer), Cloudflare, atau D1. APK memakai build debug yang sudah ada pada skrip; pemasangan Android fisik, kesesuaian signature untuk upgrade, printer, login/tema, dan notifikasi belum diuji. Berikutnya uji instalasi dan navigasi APK owner biru pada HP, lalu lanjut V03 sesuai catatan; signing permanen untuk distribusi dapat disiapkan terpisah.


### 27 Desember 2026 — V05 APK permanen dan kompatibilitas update
- Pemilik menyetujui penandatangan permanen serta penyimpanan keystore dan sandi khusus QR Laundry sebagai **GitHub Actions Secrets** (`APK_SIGNING_KEYSTORE`, `APK_SIGNING_PASSWORD`). Cadangan privat terenkripsi dan sandi terpisah disimpan untuk pemilik dengan persetujuan; material privat tidak masuk Git, artifact, release, atau catatan publik. Sertifikat publik SHA-256: `4435e3bfb5fcefabdd5f2c9b30ff0360e8779953383306a5bdd62e913f937a4f`.
- PR #3 https://github.com/Management-Loundry/Qr_Loundry/pull/3, merge main `8e27252ed8ff513626700f2782e373d38875dda3`. Perubahan terbatas pada `apk/build.sh`, `apk/sign.sh`, `apk/signing-cert.sha256`, workflow build APK, README, dan .gitignore. ID paket `com.laundry.customer` dan `com.laundry.owner`, tujuan URL, MainActivity, printer, halaman web, backend, D1 dan fungsi lain dipertahankan. Build release unsigned tanpa secret; signing hanya dalam step terpisah, menolak sertifikat lain, verifikasi signature, ID paket, versionCode/versionName, APK non-debuggable. VersionCode 1000 + run number; publikasi hanya main dan mencegah rilis yang lebih rendah menimpa tautan terbaru.
- Tes awal branch #2 dan #3: kompilasi release kedua APK lulus, penandatanganan APK customer terverifikasi cryptographic v2/v3 dengan fingerprint sesuai, parser awal gagal karena format output terbaru `V3.0 Signer:`; tidak ada publikasi. Parser diperbaiki dan diuji terhadap format lama/baru. Build main #4 **sukses**: https://github.com/Management-Loundry/Qr_Loundry/actions/runs/52115595041. Log VERiFIED kedua paket menunjukkan versionCode=1004, versionName=1.1.4 dan SHA-256 sertifikat identik sesuai pin, v2/v3 valid. Artifact ZIP laundry-apk ID 17978831451 (8690630 bytes). Publikasi ke `apk-latest` lulus, dua APK release berstatus uploaded dengan ukuran masing-masing 4.775.290 byte; tag unduhan stabil: https://github.com/Management-Loundry/Qr_Loundry/releases/tag/apk-latest.
- Pemeriksaan CI Worker `52115594937`: npm ci, sintaks, tes V02, dry-run lulus; job deploy GitHub dilewati. Tidak mengubah pengaturan Cloudflare atau basis data. Pemasangan/upgrade fisik, Bluetooth, notifikasi, dan login HP belum diuji. Transisi pertama dari APK debug berbeda sertifikat mungkin perlu uninstall satu kali setelah mengamankan data pengaturan lokal dan memastikan login; update permanen berikutnya tidak boleh mengganti ID paket atau kunci. Jangan jalankan ulang workflow debug historis untuk publikasi.


### 27 Desember 2026 — Rencana pengembangan marketplace multi-agen dan kurir (permintaan pemilik)

**Tujuan:** perluas QR Laundry menjadi platform toko online multi-penjual (marketplace lokal) sekaligus layanan laundry dan pengiriman. Pemilik meminta APK tersendiri untuk agen/penjual (hanya toko online, tanpa menu laundry), penyesuaian tahapan laundry mengikuti layanan yang dipesan customer, dan APK tersendiri untuk kurir yang menangani penjemputan/pengantaran. Pendapatan pengelola dapat berupa komisi persentase harga penjualan atau margin/pendapatan ongkir; tarif ditentukan kemudian. Desain harus tetap khas proyek ini, bukan salinan antarmuka marketplace lain.

**Inventaris yang dibaca:** README.md, schema.sql, src/worker.js, src/toko.js, apk/build.sh. Shop saat ini menggunakan tabel shop_products/shop_orders tanpa kepemilikan toko per penjual; users membatasi role owner/admin/cashier; kurir yang tersimpan pada shop_orders saat ini adalah nama metode pengiriman, bukan akun/tugas kurir. Jangan menganggap fitur multi-penjual/kurir sudah tersedia. Pertahankan API, tabel, data, katalog, kasir, printer, dan APK lama; perluasan menggunakan modul/API terpisah dengan migrasi aditif. Verifikasi V02/V03/V04/V06 dan regresi APK sebelum rilis produksi fitur baru.

**Rancangan peran dan aplikasi (usulan teknis):**
- Super Admin/pengelola platform: web khusus pusat kontrol; setujui/aktifkan toko dan kurir, kelola biaya komisi/ongkir, wilayah layanan, tugas kurir, dashboard transaksi, audit, pembatalan/sengketa dan rekonsiliasi. Pisahkan wewenang pengelola platform dari owner laundry.
- APK Customer (paket lama com.laundry.customer): satu akun untuk belanja produk berbagai toko dan memesan laundry; katalog, keranjang, riwayat, pilihan alamat, ambil sendiri/antar-jemput, status, rincian biaya. Pesanan dipisahkan per toko/layanan; pembayaran dan ongkir transparan. Produk lama tetap mudah ditemukan.
- APK Owner Laundry (paket lama com.laundry.owner): operasional asli dipertahankan; tambah antrean sesuai layanan terpilih, detail dan status pekerjaan, konfirmasi timbang/biaya jika berubah dengan persetujuan customer, serah terima kurir, laporan laundry. Kasir dan printer tetap.
- APK Agen/Penjual (usulan com.laundry.seller, halaman /seller.html): login/pendaftaran dan persetujuan; profil toko, foto produk, kategori, harga, stok, varian bila diperlukan, jam buka, pesanan, siapkan barang, panggil kurir, status pengiriman, laporan penjualan, komisi dan penghasilan bersih. Tidak menampilkan menu laundry ataupun data toko lainnya.
- APK Kurir (usulan com.laundry.courier, halaman /courier.html): login/aktivasi, status tersedia, daftar tugas yang ditawarkan/ditugaskan, terima/tolak, alamat/navigasi, kontak sesuai tugas, ongkos/jasa, bukti serah terima (PIN atau foto sesuai kebutuhan), status dan riwayat. Sediakan web responsif untuk akses alternatif. Kurir hanya bertugas logistik, tidak mengubah status pencucian atau harga barang/layanan.
- APK baru memakai identitas paket berbeda dari APK lama; gunakan sistem penandatanganan permanen yang sudah tersedia, jangan mengganti identitas atau sertifikat APK lama. Ikon/tema berbeda sesuai peran. Jangan mempublikasikan APK sebelum halaman tujuan benar-benar tersedia dan akses teruji.

**Alur layanan:**
1. Produk: pelanggan checkout -> agen menerima -> siapkan barang -> siap diambil -> tugas kurir dari toko ke pelanggan -> dalam perjalanan -> diterima -> penyelesaian. Jika ambil sendiri, tak perlu kurir.
2. Laundry antar-jemput: customer memilih layanan, jadwal/alamat -> tugas jemput dari pelanggan ke laundry -> diterima laundry -> proses berdasarkan pilihan -> siap -> tugas antar dari laundry ke pelanggan -> diterima/selesai. Jemput dan antar merupakan tugas terpisah, dapat dilaksanakan kurir berbeda; jika customer pilih antar/ambil sendiri, jangan buat tugas yang tidak diperlukan.
3. Tahapan operasional laundry berdasarkan layanan yang disnapshot ketika order dibuat, dapat dikonfigurasi owner: cuci basah = cuci, siap; cuci kering = cuci, kering, siap; cuci setrika = cuci, kering, setrika, siap; setrika saja = setrika, siap. Nama/tahapan dapat berbeda sesuai praktik laundry. Owner/staf menandai proses; customer dan kurir melihat progres seperlunya, kurir hanya diwajibkan menjemput/antar. Untuk beberapa layanan dalam satu order, kelola progres per item/batch dan nyatakan siap ketika semua tuntas. Status pekerjaan, pengiriman, dan pembayaran terpisah. Alur pembatalan, gagal jemput/antar, penjadwalan ulang, pengembalian dan koreksi tercatat.

**Pendapatan platform (konfigurasi pengelola, belum menetapkan tarif):**
- Mode A: komisi persentase atas nilai barang (tidak termasuk ongkir); dapat dikonfigurasi keseluruhan/per toko atau kategori dengan aturan prioritas jelas.
- Mode B: komisi 0%, pendapatan dari selisih ongkir pelanggan dan pembayaran jasa kurir. Ongkir dapat berupa tarif zona/tetap atau per jarak dengan minimum yang dapat diatur; jangan mengklaim jarak aktual tanpa layanan pemetaan yang teruji.
- Mode C: komisi + margin ongkir (opsional). Ongkir kurir untuk dua perjalanan laundry dihitung transparan sesuai pilihan.
- Simpan snapshot tarif, subtotal barang/layanan, diskon, ongkir dibayar, komisi, jasa kurir, penerimaan penjual, bagian platform, pembayaran/refund pada order. Perubahan pengaturan hanya berdampak pada pesanan baru; gunakan integer rupiah dan transaksi atomik/idempotensi untuk stok serta pencatatan keuangan. Contoh fiktif: barang Rp100.000, komisi 5%=Rp5.000, ongkir Rp10.000, jasa kurir Rp8.000, total customer Rp110.000, penjual Rp95.000, kurir Rp8.000, platform Rp7.000 sebelum biaya lain. Contoh bukan penetapan tarif. Jangan otomatis mencairkan atau menahan uang nyata tanpa keputusan pengelola dan integrasi pembayaran yang disepakati; mulailah dengan pencatatan pembayaran, COD/transfer manual jika disetujui, rekonsiliasi, status bayar terpisah. Pembayaran online asli fase tersendiri.

**Keamanan dan data:** desain tabel tenant toko + akun/keanggotaan, produk/order marketplace dengan store_id, item/price snapshot, kebijakan tarif, ledger, courier job, histori status, proof dan audit. Akun customer terautentikasi untuk riwayat pribadi. Jangan mengendurkan currentUser atau role lama; enforce kepemilikan di semua baca/tulis termasuk upload, ekspor, laporan dan ID langsung. Kurir hanya melihat data alamat/kontak pada tugas yang terkait, minimalkan data dan izin lokasi; pelacakan GPS opsional hanya saat tugas aktif dengan persetujuan pengguna. Klaim tugas atomik agar dua kurir tidak mengambil tugas sama; transisi valid, verifikasi bukti, server-authoritative price/stock, anti duplikasi, pembatasan laju dan validasi. Notifikasi real-time/foreground dan background dievaluasi dan diuji sebelum diklaim; jangan mengandalkan polling aplikasi tertutup sebagai jaminan.

**Tahapan usulan (disetujui secara arah oleh permintaan pemilik, detail bisnis dan rilis menunggu konfirmasi):**
- V07: fondasi multi-tenant, account role khusus, persetujuan toko/kurir dan konfigurasi tarif Super Admin. Migrasi aditif lokal/staging, pertahankan seluruh data lama tanpa reset; uji role isolation.
- V08: toko agen, katalog multi-penjual Customer dan checkout per toko; komisi/ongkir/snapshot, stok dan laporan. Uji 2 toko dengan akun berbeda, transaksi bersamaan, pemisahan akses dan pembatalan.
- V09: laundry workflow dinamis mengikuti pilihan customer; tugas kurir barang dan laundry, penjemputan serta pengantaran terpisah, web kurir, penugasan dan bukti serah terima. Uji cuci basah/kering/setrika, skenario ambil sendiri, penugasan ganda dan gagal antar.
- V10: APK Agen/Penjual dan Kurir permanen, update Customer/Owner tanpa bentrok, notifikasi sesuai izin, UI mobile/desktop, verifikasi cetak/fitur lama, staging dan uji HP fisik. Portal pengelola, rekonsiliasi, laporan dan kesiapan rilis.
- V11 opsional: gateway pembayaran, settlement resmi, pelacakan lokasi aktif dan optimasi tarif/promo setelah model operasional disetujui. Jangan menerapkan transaksi uang nyata pada prototipe.

**Keputusan yang perlu dipastikan sebelum produksi:** area layanan awal; mekanisme penugasan kurir (pengelola menugaskan manual atau kurir ambil dari daftar terbatas; usulan hybrid), pihak penerima pembayaran dan cara rekonsiliasi/pencairan, fee aktual dan sumber biaya, aturan pengembalian dan persetujuan penjual/kurir. Semua nominal dapat diatur kemudian. Jika satu operator mengelola laundry sendiri, jangan mengharuskan pengembangan multi-outlet laundry sebagai prasyarat.

**Status sesi:** hanya perencanaan dan catatan AGENTS.md; belum ada implementasi, migrasi database, APK baru, uji integrasi, perubahan konfigurasi Cloudflare, atau deployment. Selanjutnya gunakan branch/PR terpisah V07 untuk fondasi setelah konfirmasi pemilik; jangan mengubah baseline QR Laundry yang berjalan.


### 27 Desember 2026 — Hotfix login Owner sebelum V07
- Pemilik melaporkan APK Owner menampilkan "Terjadi kesalahan server" ketika login. Prioritas V07 ditunda sampai login diuji ulang.
- Bukti produksi sebelum patch: health HTTP 200, seluruh database/schema/ownerConfigured true; kontrol sandi salah HTTP 401. Cloudflare Observability mencatat POST /api/auth/login error pada 20:37 WIB, stack `passwordHash -> ensureOwner -> fetch` sesudah validasi Secret; implementasi lama menggunakan 120.000 iterasi WebCrypto PBKDF2, melampaui batas produksi Worker yang terdokumentasi di issue workerd #1346. Kegagalan bukan APK signing atau kehilangan binding.
- PR #4 https://github.com/Management-Loundry/Qr_Loundry/pull/4, merge main `9ac8b0bb0b936ddae9515911577f2fbd18655d45`. Hanya src/worker.js dan tests/v02-security.test.mjs. Hash baru memiliki format versi/algoritme/faktor kerja PBKDF2-SHA256 100.000 (salt acak); staf legacy 120.000 tetap diverifikasi dengan Node crypto, kompatibilitas lulus runtime lokal; Owner legacy disinkronkan setelah validasi Secret dengan pencabutan sesi lama, tanpa hashing ganda Owner. Tidak mengubah ADMIN_PASSWORD, bypass, token APK, hak akses, API publik, skema atau konfigurasi database. Catatan keamanan: 100k mengikuti batas WebCrypto host, evaluasi KDF dengan batas CPU host sebelum V07 skala multi-tenant.
- Uji lokal: 10/10 Node/SQLite (termasuk guard batas WebCrypto 100k, bootstrap + repeat owner hanya satu derivasi, staf legacy dan baru, denial/role/sesi/rate limit), Wrangler dry-run lulus; Miniflare/workerd D1 lokal menjalankan health, owner login awal/ulang, staf lama/baru, akses terlarang dan toko lulus. CI PR 52117544456 sukses.
- Sebelum rilis, versi rollback produksi `ad1dd29f` (commit 8e27252...) terverifikasi, D1 sama dan Time Travel 7 hari tersedia; pemulihan tidak dijalankan. Cloudflare Builds produksi `c199e362-6556-4e7d-85ad-87b619124ee5` sukses, version `3eed10df` aktif 100% pada commit main hotfix. Smoke setelah rilis: /api/health HTTP 200 semua true, /api/auth/me dan /api/admin/orders tanpa sesi 401, sandi salah 401. Tidak ada migrasi atau reset database, tidak ada perubahan build APK. Uji login dengan sandi asli dan HP fisik menunggu pemilik; tidak meminta sandi dalam chat. Jangan nyatakan uji produksi login sukses sampai ada bukti.
- Pengamatan terpisah: log APK Owner melakukan request `/admin.html/api/admin/orders` (URL polling dibentuk dari path owner); tidak menjadi penyebab kegagalan login, belum diubah agar hotfix tetap terarah. Evaluasi pada tahap notifikasi APK setelah login normal.
- Berikutnya: pemilik menguji login APK permanen yang terpasang; bila normal, catat hasil, uji fitur inti V03 sebelum mulai pengembangan V07. 

### 27 Desember 2026 — V07 fondasi marketplace
- Pemilik mengonfirmasi APK Owner sudah bisa login setelah hotfix. Mengizinkan V07 dan aktivasi setelah semua uji lulus, memilih sandi Owner lama untuk login `superadmin` (opt-in `MARKET_USE_OWNER_PASSWORD=true`), serta satu kunci keamanan internal terenkripsi. Tidak membuat akun Super Admin di tabel users lama. Username dan sesi marketplace terpisah; pemilik diminta tidak membagikan sandi Owner kepada staf.
- Implementasi branch V07: `src/marketplace.js` dengan API namespace /api/market; migrasi aditif 0006 dan schema.sql; halaman /superadmin.html, /seller.html, /courier.html, UI/CSS dan header keamanan khusus; tes V07 dan CI. Role seller/courier pending, aktif, ditangguhkan/ditolak; pengelola menyetujui, revision membatalkan sesi lama; profil satu toko per akun, isolasi di query server; kurir hanya profil dan kesiapan; tarif global/per toko, 3 mode, snapshot revisi konfigurasi dan simulasi, tanpa aliran pembayaran/order nyata. Secret internal `MARKET_AUTH_KEY` harus tetap stabil, akses dimatikan jika secret atau flag belum dikonfigurasi.
- Uji lokal Node: V02 10/10 dan V07 8/8 lulus, termasuk reuse password secara eksplisit dan pemisahan sesi, migrasi idempoten, 2 toko, perubahan status, tarif dan legacy. Wrangler dry-run 18 aset lulus. Uji runtime Miniflare/D1 lokal alur registrasi/approval, profil, tarif, override, akses/legacy login lulus. Uji UI Chromium lokal berhasil: Super Admin desktop (ringkasan dan simulasi tarif), pendaftaran agen mobile, persetujuan dari Super Admin, login ulang agen, pendaftaran dan profil kurir mobile; tanpa page error. Screenshot diperiksa. Rilis dicatat setelahnya. Tidak ada kode APK, halaman lama, atau API lama yang diganti selain dispatch namespace baru.
- Batas V07: belum katalog/order marketplace, penjemputan/pengiriman nyata, APK Agen/Kurir, maupun payment gateway; V08–V10 sesuai roadmap. Reset password staf marketplace perlu dirancang sebelum peluncuran massal. Tarif awal tidak ditentukan.


### 27 Desember 2026 — V07 rilis produksi selesai (uji login Super Admin oleh pemilik menunggu)
- PR #5 https://github.com/Management-Loundry/Qr_Loundry/pull/5, head `58ed4d1e6c08e0e574c328bd77448bbef13d695a`, CI PR `52119911620` sukses; merge `14b02c023cb7c7b3b7035a3c0aed7213b98e0a4a`. Pemilik memberikan izin eksplisit aktivasi setelah uji lulus. V02 dan V07, dry-run dan runtime D1 lokal, UI desktop/mobile lulus.
- D1 target `qr-loundry` (ID e3daafb9-4539-466a-b219-c5c11d53be2a) dikonfirmasi. Time Travel aktif; bookmark baru diperoleh sebelum migrasi. Konsol D1 menjalankan DDL 0006 idempoten, sukses. Hasil hitung agregat data lama sebelum/sesudah identik; 7 tabel marketplace baru terverifikasi. Tidak membuat akun/produk/tarif fiktif atau memindahkan transaksi produksi. Histori migrasi Wrangler cloud belum direkam; DDL 0006 IF NOT EXISTS kompatibel dengan migrasi Wrangler berikutnya.
- Cloudflare runtime production: `MARKET_AUTH_KEY` Secret acak 32 byte/64 hex tersimpan encrypted; `MARKET_USE_OWNER_PASSWORD=true`, `MARKET_ENABLED=true`. Tidak menyalin/mengubah ADMIN_PASSWORD, BYPASS_LOGIN tetap false. Kunci internal tidak masuk GitHub atau chat dan tidak dibuat cadangan terpisah dalam sesi ini; harus dipertahankan agar password/akun marketplace tetap dapat diverifikasi. Pengelola dapat mempertimbangkan cadangan privat sebelum pendaftaran massal atau alur pemulihan; jangan rotasi sembarangan. Gemini dan modul lain tidak diubah.
- Cloudflare production build `e2a55b8c-3659-4198-964c-6163b7c589e7` sukses versi `5fdb91ab` aktif 100%. Verifikasi HTTP produksi: /api/health 200 (ok/database/schema/ownerConfigured true), /api/market/health 200 (ok/enabled/configured/schema true), API admin/seller/courier tanpa token 401, kontrol sandi Super Admin salah 401; /superadmin.html, /seller.html, /courier.html, /admin.html, / semua 200. 
- Link: https://qr-loundry.donyfar90.workers.dev/superadmin.html (username superadmin, sandi Owner lama sesuai keputusan), https://qr-loundry.donyfar90.workers.dev/seller.html dan https://qr-loundry.donyfar90.workers.dev/courier.html. Pemilik diminta uji login nyata; belum mengklaim login Super Admin produksi sukses sebelum konfirmasi. Tidak memulai V08 sampai pemilik mengonfirmasi dan mengarahkan lanjut. APK lama tetap V1.1.4; APK agen/kurir belum dibuat (V10 sesuai roadmap).

### 27 Desember 2026 — V08 marketplace (COD, tenant toko)
- Pemilik mengonfirmasi Super Admin V07 dapat login, meminta V08, memilih COD / bayar saat ambil barang atau diterima, pengantaran manual sementara; menyetujui aktivasi produksi setelah pengujian lulus, hanya tabel tambahan, tanpa menghapus data/ganti APK.
- Implementasi: migrasi aditif 0007 + schema (7 tabel baru dan 6 trigger), namespace /api/market/v08, katalog publik, akun pembeli terpisah, produk/foto/stock/revisi milik agen aktif, keranjang per toko, quote server (tarif V07 global/override), snapshot biaya, idempotency dan transaksi stok atomik. Penjual mengubah status baru → diproses → siap → selesai dengan konfirmasi COD aktual; pembatalan mengembalikan stok sekali; pembeli dapat batalkan saat baru. Laporan transaksi selesai untuk penjual dan Super Admin. Tidak mengubah sandi/kunci atau role lama. Halaman pelanggan /marketplace.html (link dari toko lama), seller dan Super Admin mendapat menu baru. Gambar dikompresi di browser, dibatasi 96 KiB, tipe JPEG/PNG/WebP; bukan penyimpanan gambar eksternal.
- Pengaturan awal: MARKET_V08_ENABLED=true untuk mengaktifkan (V07 dan laundry tetap independen). Tarif belum ditetapkan oleh pengembang: Super Admin harus menyimpan tarif global atau khusus toko sebelum checkout. COD hanya catatan manual, tidak ada transfer/pencairan atau pembayaran nyata oleh server. Tidak ada penggunaan GPS/kurir otomatis; ongkir tetap berdasarkan kebijakan V07, bukan jarak aktual. Tidak ada pembaruan APK; instalasi fisik belum diuji. Agen ditangguhkan tidak bisa mengelola pesanan sampai diaktifkan kembali; penanganan sengketa/refund, rekening/settlement dan pemulihan akun perlu tahap berikutnya.
- Uji lokal: V02 10/10, V07 8/8, V08 7/7, Wrangler dry-run 21 aset lulus, workerd/Miniflare D1 runtime alur order, replay, pembatalan, status, laporan, histori dan legacy lulus. Perbaikan hasil UPDATE D1 dengan trigger memakai UPDATE RETURNING dan event trigger; pengujian kedua lulus. Uji UI browser lokal pelanggan mobile checkout, agen menerima/mengubah status COD dan laporan, katalog desktop. Tidak ada pesanan/akun/tarif fiktif di produksi.
- Berikutnya: verifikasi CI PR, cadangan Time Travel database target, migrasi aditif dan aktivasi Cloudflare, smoke test produksi, lalu V09 mengikuti roadmap. Catat hasil produksi terpisah.

### 28 Desember 2026 — V08 rilis produksi
- PR #6 https://github.com/Management-Loundry/Qr_Loundry/pull/6, head `93b515bd932c5a5caedbfe3c533863666de4425d`; CI pull_request `52122747276` sukses. Merge main `42bd3745e16963cb6830c6e59e63e76c7a02aed8` setelah persetujuan pemilik, seluruh tes dan migrasi.
- D1 `qr-loundry` ID yang sama. Backup Time Travel bookmark dibuat dan diverifikasi sebelum DDL 0007; penambahan 7 tabel dan 6 trigger terverifikasi (total 14 tabel marketplace, 6 trigger). Hitung agregat data lama sebelum/sesudah tetap sama; tidak memakai perintah reset/restore atau migrasi destruktif. Tidak ada akun, produk, tarif atau pesanan uji di produksi. Histori migrasi Wrangler belum dicatat karena DDL dijalankan melalui Console; DDL IF NOT EXISTS idempoten.
- Runtime variable `MARKET_V08_ENABLED=true` tersimpan di Production; MARKET_AUTH_KEY, ADMIN_PASSWORD, MARKET_ENABLED, MARKET_USE_OWNER_PASSWORD, dan binding DB tidak diubah. Cloudflare Builds `c93b7ea4-a631-4ddb-b39a-1861ade75e60` sukses; versi `d7eaec97-68e5-4492-b052-70678c4d0ff0` Ready dan aktif 100%. Smoke test produksi HTTP 200: /api/health semua true, /api/market/health semua true, /api/market/v08/health ok/enabled/schema/cod true; katalog kosong HTTP 200. API seller/products, customer/orders dan admin/report tanpa sesi mengembalikan 401. Halaman /, /admin.html, /laundry.html, /marketplace.html, /seller.html, /superadmin.html dan /courier.html HTTP 200 setelah redirect .html. Catatan: pengujian transaksi utuh hanya di D1 runtime lokal dan browser lokal, belum pada pengguna nyata di production.
- Langkah pemilik: login superadmin dengan sandi Owner lama, atur tarif, agen mendaftar dan disetujui, unggah produk. Pembeli dapat daftar/login dan checkout COD per toko. Belum ada gateway pembayaran, pengantaran manual, tidak ada APK baru. Berikutnya uji penggunaan nyata sebelum V09 (workflow jenis laundry dan tugas kurir). Jangan mengganti paket/kunci APK lama.

### 28 Desember 2026 — V09 workflow laundry dan dispatch kurir
- Pemilik menyetujui self-claim oleh kurir aktif tanpa penunjukan, aktivasi Cloudflare hanya setelah uji lulus dan backup, migrasi aditif; APK lama tetap.
- 0008: lima tabel V09, sepuluh trigger. Tidak menghapus/memindahkan data lama; pesanan V08 yang sudah ada tetap pengantaran manual. Flag runtime MARKET_V09_ENABLED. Owner harus menyimpan outlet, wilayah, nomor telepon, ongkir/jasa kurir per perjalanan dan memetakan nama layanan yang tidak cocok preset. Konfigurasi dan tahapan dibekukan pada pesanan baru. Cuci basah hanya cuci, cuci kering cuci+pengeringan, cuci setrika cuci+pengeringan+setrika; setrika saja dan tahapan khusus didukung. Pesanan campuran menggunakan gabungan tahap sesuai item. Pelanggan memilih jemput/antar masing-masing atau datang sendiri; ambang gratis ongkir lama dihormati. Setelah outlet siap, checkout harus mengirim format V09 untuk mencegah bypass tarif; muat ulang web lama.
- Kurir aktif dan tersedia melihat tugas terbuka pada wilayah profil sama persis (tidak memakai GPS). Alamat/kontak lengkap hanya setelah klaim berhasil; satu klaim atomik. Penjemputan dan pengantaran adalah dua tugas independen; marketplace delivery baru terbuka saat barang siap; barang tidak dapat dibatalkan otomatis setelah fisik diambil. Serah terima menyimpan nama penerima, catatan, waktu server, COD jika marketplace. Bukti merupakan catatan kurir, bukan verifikasi identitas/transfer uang. Super Admin memantau serta dapat membuka ulang tugas yang belum diambil secara fisik, bukan menunjuk kurir. Kendala setelah pickup hanya kurir bersangkutan melanjutkan; pengelola membantu manual. Belum ada GPS, foto bukti, settlement/pencairan, payment gateway, APK baru, atau uji perangkat nyata.
- Uji lokal: V02 10/10, V07 8/8, V08 7/7, V09 5/5; Wrangler dry-run (23 aset), runtime Miniflare D1 nested trigger serta dua perjalanan laundry dan COD marketplace lulus. Verifikasi produksi dicatat terpisah sesudah CI, cadangan dan aktivasi.

### 28 Desember 2026 — V09 rilis produksi
- PR #7 https://github.com/Management-Loundry/Qr_Loundry/pull/7; head 35c470065592f0fe55ff589f5b9bdcdf6368f9ea, CI PR 52179122756 sukses; merge main 5b8300f2567c4d6775c91796c0088c70bf56df17, CI push 52179692655 sukses. Chromium mobile 390×844: pelanggan melihat tahap serta pilihan jemput/antar; kurir hanya mendapat alamat setelah klaim, dapat ambil barang dan catat penerima; menu Layanan Owner memuat konfigurasi/tahapan; tanpa error JS. Test transaksi dilakukan di database lokal fiktif, bukan production.
- D1 qr-loundry: bookmark Time Travel baru diperoleh sebelum migrasi dan diverifikasi. DDL 0008 sukses via Console; verifikasi 5 tabel, 10 trigger dan 3 indeks baru; hitung agregat orders/services/users/settings/market accounts/order/product/store/courier sebelum dan sesudah identik (0/0/1/8/0/0/0/0/0). Histori migrasi Wrangler belum dicatat karena eksekusi DDL Console; idempoten. Tidak memodifikasi atau menambah data bisnis nyata, tidak mengubah sandi/kunci atau APK.
- Runtime flag MARKET_V09_ENABLED=true pada Production, flag lama dan secret ADMIN_PASSWORD/MARKET_AUTH_KEY dipertahankan. Cloudflare build b9028d41-4b4b-4cfc-aaf5-6a4d8bf86aea sukses, versi dcb0e09a Ready aktif 100%. Smoke curl: /api/health 200 semua true; V07 health 200 semua true; V08 health 200 semua true; V09 health 200 ok/enabled/schema true assignment self laundry_configured false; /api/shop 200 enabled true ready false dan 0 layanan; katalog 200 kosong; V09 courier/available, admin/jobs, admin/v09/config tanpa sesi 401; admin.html, laundry.html, marketplace.html, seller.html, courier.html, superadmin.html, dispatch-ui.js dan laundry-v09-owner.js seluruhnya 200 setelah redirect. 
- Tugas awal pemilik: masuk Owner > Layanan, tambahkan layanan yang dijual, simpan outlet/wilayah/telepon dan biaya per leg beserta jasa kurir, tetapkan proses jika belum dipetakan. Tidak menetapkan tarif atau alamat fiktif. Kurir daftar, disetujui Super Admin, gunakan nama wilayah yang sama persis dan status tersedia. Uji nyata menggunakan akun sendiri. V10 berikutnya: APK agen serta kurir secara terpisah, identitas paket dan kunci permanen; jangan lanjutkan tanpa arahan pemilik. 

### 28 Desember 2026 — V10 APK Agen dan Kurir permanen
- Pemilik mengarahkan lanjut V10. Dua APK online khusus peran dibuat di `apk-roles/` dengan workflow tersendiri; kode, APK Owner/Customer, data, sandi dan secret lama tidak diubah. Package `com.laundry.seller` (QR Laundry Agen, ikon hijau toko) dan `com.laundry.courier` (QR Laundry Kurir, ikon biru pengiriman), minSdk 23 targetSdk 35. Kedua APK membuka hanya portal perannya di origin HTTPS production, tidak menyimpan sandi native, menolak navigasi ke peran/host lain dan TLS tidak valid. Izin hanya INTERNET; pemilih foto Agen menggunakan system picker. Tidak ada JS interface, izin lokasi, kamera, Bluetooth, penyimpanan luas, push background, maupun pembayaran gateway. Login, approval, tarif, transaksi COD, dan klaim kurir tetap fungsi backend V09. Perlu koneksi internet; bukan aplikasi offline.
- Build JDK 21, javac/d8/aapt2 Android SDK 35.0.0, tanpa perubahan build lama. PR tidak menerima secret; push main menggunakan secret APK_SIGNING_KEYSTORE/APK_SIGNING_PASSWORD yang sudah ada, pin sertifikat permanen di apk/signing-cert.sha256. Verifikasi ID/label/launcher/versi/izin, zipalign, signature V2 dan fingerprint sebelum publikasi. versionCode 10000+run number; versionName 10.0.run (naik per build). Rilis `apk-roles-latest` terpisah dan tidak menimpa `apk-latest`, link unduhan stabil. Petunjuk ada di apk-roles/README.md. Shell syntax dan XML lokal lulus; hasil kompilasi, penandatanganan dan publikasi dicatat setelah CI. Uji HP fisik belum dilakukan.

### 28 Desember 2026 — V10 rilis APK permanen selesai
- PR #8 https://github.com/Management-Loundry/Qr_Loundry/pull/8; build PR pertama menemukan javac LambdaMetafactory dari android.jar. Diperbaiki menggunakan listener kelas anonim (head 2713a84a755b5a0617dd562b0a2520ff35d6b059); CI APK PR 52184641314 sukses (dua package/label/launcher/minSdk/targetSdk/izin diverifikasi), CI Worker PR 52184641292 sukses. Merge main f17398d8e88756faebe7ac46024800846700616e. CI push Worker 52184712512 dan APK 52184712451 sukses. 
- APK rilis 10.0.3 / versionCode 10003: kedua file ditandatangani dan terverifikasi v1/v2/v3 (satu signer), sertifikat SHA-256 sama dengan pin permanen 4435e3bfb5fcefabdd5f2c9b30ff0360e8779953383306a5bdd62e913f937a4f. APK seller com.laundry.seller, APK courier com.laundry.courier, Android 6+ / target 35, hanya INTERNET. Zipalign, badging dan checksum lulus. Artifact 18005841546; rilis https://github.com/Management-Loundry/Qr_Loundry/releases/tag/apk-roles-latest berhasil dengan kedua APK (masing-masing 16861 byte) dan SHA256SUMS.txt. Mengunduh ulang ketiganya melalui link Releases berhasil; hash dan ZIP/APK valid. APK sangat kecil karena pembungkus native WebView tanpa mengemas situs; internet dan Android System WebView dibutuhkan.
- Unduhan stabil: https://github.com/Management-Loundry/Qr_Loundry/releases/download/apk-roles-latest/laundry-seller.apk dan https://github.com/Management-Loundry/Qr_Loundry/releases/download/apk-roles-latest/laundry-courier.apk. Rilis Owner/Customer apk-latest tetap v1.1.4 (dua aset lama); tidak ada perubahan pada kode APK lama atau backend/database/sandi. Smoke portal seller.html & courier.html HTTP 200, V09 health 200 enabled true/assignment self/configured false (Owner perlu mengatur outlet/layanan). 
- Uji instalasi pada HP fisik, login, upload foto via Android picker, dan transaksi sungguhan belum dilakukan; pemilik diminta uji kedua APK berdampingan dengan Owner/Customer. Push ketika APK ditutup, GPS, foto bukti kurir, pembayaran/settlement bukan bagian dari V10 ini. V11 (gateway) hanya setelah keputusan pemilik.


### 28 Desember 2026 — V11 Keuangan dan Midtrans Sandbox
- Pemilik memilih Midtrans Sandbox dahulu, pencairan otomatis direncanakan setelah akun merchant dan prosedur resmi tersedia, aktivasi Cloudflare setelah uji lulus dengan migrasi tambahan tanpa penggantian APK.
- 0009 menambah satu tabel khusus sesi sandbox dan dua view accrual read-only dari snapshot order COD selesai dan tugas terkirim. Tidak memodifikasi data bisnis. Laporan bukan saldo rekening/payout. Biaya laundry dan marketplace dibedakan; kurir delivery marketplace menunggu konfirmasi COD. Menu Super Admin, Agen dan Kurir diinformasikan sesuai akses. Sandbox hanya Super Admin; tidak ada pembayaran pelanggan nyata/cair dana. Dua secret Sandbox diperlukan, lihat docs/V11-FINANCE.md, yang juga berisi rencana pencairan. Tanda tangan SHA-512 menggunakan Signature Secret Key terpisah sesuai dokumentasi Midtrans 28 Oktober 2026; GET Status provider, amount/order/transaction ID, status/fraud diverifikasi. Kunci production tidak didukung; tidak menyimpan key di GitHub/chat.
- Uji lokal V02 10, V07 8, V08 7, V09 5 (tambahan ledger dengan transaksi nyata lokal), V11 1 (skenario mock status, signature, replay, isolasi, timeout) lulus. Dry-run Wrangler dan Miniflare D1 lokal lulus. Uji jaringan Midtrans Sandbox nyata menunggu kedua kunci dan konfigurasi; tidak mengklaim gateway siap menerima uang. Rilis setelah CI & backup, catat hasil terpisah. APK lama tetap; instalasi perangkat nyata belum diuji.

### 28 Desember 2026 — V11 rilis production
- Setelah pemilik mengonfirmasi akses akun Cloudflare QR Laundry, Time Travel D1 7 hari dikonfirmasi dan bookmark pemulihan baru diperoleh sebelum migrasi 0009. DDL di Console D1 target qr-loundry berhasil; empat objek baru (1 tabel, 2 view, 1 indeks) terverifikasi; hitungan orders/services/users/settings/market accounts/orders/products/stores/couriers/jobs sebelum dan sesudah identik (0/0/1/8/0/0/0/0/0/0). Sandbox dan view kosong. Tidak ada penghapusan, reset, perubahan kredensial atau data bisnis; DDL idempoten, histori migrasi Wrangler belum dicatat. Bookmark bukan backup offline dan window terbatas.
- PR #9 head d898d7b118c6a728bd7eb889b15e17801d515cab, CI PR 52240495670 sukses, merge main 300cdd2257ebf818fd89b9d16da6a79ff476e282, CI push 52241503968 sukses. Build Cloudflare 51f89c6f-2967-4600-89f3-69d891c3ef48, versi kode 5100a376 Ready dan aktif 100% sebelum flag. Runtime MARKET_V11_ENABLED=true ditambahkan di Production setelah build berhasil; flag dan secret lama tetap, BYPASS_LOGIN=false dan binding DB qr-loundry tetap.
- Smoke produksi: /api/health dan /api/market/health 200, V08 health COD true, V09 health assignment self (outlet belum dikonfigurasi), V11 health ok/enabled/schema true, mode sandbox, cod true, payout planning_only, sandbox_configured false. Ledger/sandbox tanpa sesi 401; V09 tugas dan V08 produk seller tanpa sesi 401. /, /admin.html, /marketplace.html, /superadmin.html, /seller.html, /courier.html, /finance-ui.js, /marketplace-ui.js 200. Belum uji login nyata/HP fisik pada V11; data lokal uji terpisah. Tidak ada APK baru dan sandbox belum terhubung Midtrans karena kedua secret belum tersedia. Minta pemilik uji menu Super Admin; ikuti docs/V11-FINANCE.md untuk setup Sandbox khusus dan verifikasi provider, tanpa dana asli atau pencairan.
