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
| Web pelanggan dan pemesanan QR | `public/index.html` |
| Dashboard owner, admin, kasir / PWA | `public/admin.html` |
| Backend/API | `src/worker.js`, Cloudflare Workers |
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
| V01 | Inventaris fitur saat ini, audit kode/konfigurasi, baseline pengujian, petakan error yang dilaporkan. | Berikutnya |
| V02 | Keamanan dan koneksi online: login, role owner/admin/kasir, sesi, D1, binding & Secrets, koneksi repo baru ke Cloudflare tanpa kehilangan data. | Belum diuji |
| V03 | Alur transaksi: QR pelanggan, pesanan, layanan/tarif, ongkir, status cucian, pencarian, sinkron antarperangkat, validasi input dan pencegahan duplikasi. | Belum diuji |
| V04 | Operasional kasir: struk/printer thermal Bluetooth, pengeluaran, laporan omzet dan rekonsiliasi; perbaiki fitur yang ada dahulu. | Belum diuji |
| V05 | APK/PWA: build owner/customer, URL tujuan, instalasi dan pembaruan, notifikasi foreground/background sesuai kemampuan platform. | Belum diuji |
| V06 | Penyempurnaan UI responsif, uji regresi, cadangan/rollback, pengujian pengguna, rilis dan panduan pemakaian. | Belum diuji |

V01 adalah pekerjaan selanjutnya. Detail tahap bergantung pada hasil audit dan kebutuhan pemilik; jangan menambah pembayaran, multi-outlet, atau layanan berbayar baru sebelum diminta dan disepakati.

## 6. Checklist pengujian sebelum menyatakan selesai
- [ ] `npm run check` dan build dry-run Worker berhasil; periksa juga sintaks JavaScript web dan perubahan UI.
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
