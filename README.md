# Laundry QR — GitHub + Cloudflare + Gemini

## Memasang versi ini ke Cloudflare `qr-loundry` yang sudah ada
1. Gunakan repo `Management-Loundry/Qr_Loundry`. Simpan perubahan melalui branch/PR dan tinjau diff; jangan hapus kode lama. Aktifkan deployment otomatis hanya setelah uji dan persetujuan rilis.
2. Cloudflare → Workers & Pages → `qr-loundry` → Settings → **Variables and secrets** → tambah secret `ADMIN_PASSWORD` (password owner, min. 8 karakter) dan `GEMINI_API_KEY` (kunci Gemini). Hapus secret salah nama `GEMINI_MODEL` jika berisi kunci. Klik **Deploy**.
3. Pastikan Settings → Bindings ada **D1 bernama `DB`** yang menunjuk ke database `qr-loundry`.
4. Buka `/admin.html` → login `owner` + `ADMIN_PASSWORD`. Jalankan migrasi D1 sebelum rilis agar health check mengenali kesiapan semua tabel; backend tetap mempertahankan inisialisasi tabel lama.

**Autentikasi wajib (V02):** akses owner, admin, dan kasir selalu membutuhkan sesi login yang sah. Simpan `ADMIN_PASSWORD` (8–200 karakter) sebagai Secret Cloudflare. Jangan memakai mode bypass di produksi.

**Printer thermal Bluetooth (APK):** pasangkan printer lebih dulu di Pengaturan > Bluetooth HP, lalu di aplikasi buka tab Printer > Hubungkan Bluetooth > pilih printer > Cetak Uji Struk. Butuh APK versi terbaru (otomatis dibuild GitHub Actions saat `apk/` berubah; uninstall APK lama sebelum install yang baru). Di Chrome biasa hanya printer BLE yang bisa dicari.

Catatan: pengeluaran kini tersimpan di database (sinkron antar HP). Variabel `VAPID_*` di dashboard dipertahankan (`keep_vars`). Notifikasi push hanya aktif bila `VAPID_PUBLIC`, `VAPID_PRIVATE`, dan `VAPID_EMAIL` terisi.

Satu Cloudflare Worker melayani toko pelanggan (`public/index.html`), pesanan laundry (`public/laundry.html`), kasir toko (`public/kasir.html`), aplikasi owner PWA (`public/admin.html`), API (`src/worker.js`, `src/toko.js`), database D1, Web Push, dan AI Gemini.
Kode di GitHub → Cloudflare Workers Builds (jalur produksi utama). GitHub Actions menjalankan pemeriksaan; deployment alternatif hanya melalui workflow_dispatch secara sengaja.

## Cara tercepat (Node.js 22.19+; disarankan Node 24)
```bash
npm ci
npx wrangler login
npm run setup     # tanya password owner + Gemini API key, buat kunci push, migrasi D1, deploy, simpan secret
```
Kunci Gemini disimpan sebagai **secret Cloudflare** (dan `.dev.vars` lokal yang di-gitignore), tidak pernah masuk repo. Setelah itu push ke GitHub dan isi Secrets seperti di bawah agar auto-deploy aktif.

## Deploy manual (langkah demi langkah)

### 1. Cloudflare
1. `npm ci` lalu `npx wrangler login`
2. Database D1 `qr-loundry` sudah tertaut di `wrangler.toml`. Jika membuat baru: `npx wrangler d1 create qr-loundry` → salin `database_id`.
3. Kunci push: `npx web-push generate-vapid-keys` → public key ke `VAPID_PUBLIC` di `wrangler.toml`, private key jadi secret `VAPID_PRIVATE`. Ubah juga `VAPID_EMAIL`.
4. Buat **API Token**: Cloudflare Dashboard → My Profile → API Tokens → template *Edit Cloudflare Workers* (tambahkan izin *D1 → Edit*). Catat juga **Account ID** (Workers & Pages → kanan).

### 2. GitHub
1. Push folder ini ke repo (branch `main`).
2. Repo → Settings → Secrets and variables → Actions → **Secrets**:
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ADMIN_PASSWORD`, `VAPID_PRIVATE`, `GEMINI_API_KEY` (opsional, gratis di https://aistudio.google.com/apikey).
3. Tab **Variables** → `APP_URL` = `https://qr-loundry.<akun>.workers.dev` (tanpa `/` di akhir; dipakai untuk smoke test dan build APK).
4. Push ke `main` dan pull request hanya menjalankan pengecekan. Deployment GitHub Actions adalah alternatif manual melalui workflow_dispatch, setelah Cloudflare Workers Builds dinonaktifkan untuk menghindari deployment ganda. Tanpa secret Cloudflare, tahap deploy dilewati.

### 3. Pakai
Buka `/admin.html` → login `owner` + `ADMIN_PASSWORD` → Pengaturan (nama, logo, warna, info AI) → QR muncul, cetak. Tekan **Aktifkan notifikasi HP**.
Custom domain: Worker → Settings → Domains & Routes. iPhone: Safari → Bagikan → Tambah ke Layar Utama dulu, baru aktifkan notifikasi.

### Jalur produksi utama: Cloudflare Workers Builds
Worker `qr-loundry` → Settings → Builds → Connect GitHub, branch `main`, build command `npm ci`, deploy command `npx wrangler deploy`. Migrasi D1 harus dijalankan manual (`npm run migrate`). Pilih satu jalur deployment produksi agar tidak ada build dan deploy rangkap.

## Migrasi database
`migrations/` berisi SQL idempoten (`IF NOT EXISTS`) sehingga aman untuk database lama yang sudah berisi pesanan: `0001_init` (tabel dasar), `0002_multi_device` (akun & sesi), `0003_rate_limit` (pembatas laju). Jalankan manual dengan `npm run migrate`. Database lama tanpa kolom `fee`: `npx wrangler d1 execute qr-loundry --remote --command "ALTER TABLE orders ADD COLUMN fee INTEGER DEFAULT 0"`.

## Pengembangan lokal
Salin `.dev.vars.example` menjadi `.dev.vars`, isi nilainya, lalu `npx wrangler d1 migrations apply DB --local` dan `npm run dev`.

## Keamanan
Login dibatasi 10 percobaan/10 menit per IP, pesan 10/10 menit, chat AI 20/menit. Jangan menaruh password atau private key di GitHub; gunakan Secrets.

## Fitur tambahan
- **Ongkir:** atur di Pengaturan (tarif tetap + opsional gratis ongkir minimal belanja). Dihitung di server.
- **Laporan:** tab Laporan → omzet hari ini / 7 hari / 30 hari dan rincian per hari (zona WIB).
- **Login:** cukup satu password (`ADMIN_PASSWORD`), tersimpan di HP Anda.
- Jika database sudah dibuat sebelumnya: `npx wrangler d1 execute laundry --remote --command "ALTER TABLE orders ADD COLUMN fee INTEGER DEFAULT 0"`

## APK Android (customer & owner)
APK dibuat otomatis oleh GitHub Actions (`.github/workflows/build-apk.yml`), tidak perlu Android Studio.
1. Deploy Worker dulu (langkah di atas) sampai punya alamat `https://....workers.dev` atau domain sendiri.
2. GitHub repo → Settings → Secrets and variables → Actions → tab **Variables** → New variable: `APP_URL` = alamat tersebut (tanpa `/` di akhir).
3. Tab **Actions** → *Build APK* → Run workflow (±10 menit).
4. Unduh `laundry-customer.apk` dan `laundry-owner.apk` dari halaman **Releases** (`apk-latest`). Install di HP (izinkan "install dari sumber tidak dikenal").

**APK permanen:** paket `com.laundry.customer` dan `com.laundry.owner` dipertahankan. Build release menggunakan `APK_SIGNING_KEYSTORE` (base64 PKCS12) dan `APK_SIGNING_PASSWORD` sebagai GitHub Actions Secrets, alias `laundry-release`. `apk/signing-cert.sha256` memuat fingerprint sertifikat publik; build menolak kunci berbeda, memverifikasi tanda tangan, ID paket dan versi sebelum publikasi. `versionCode=1000+GITHUB_RUN_NUMBER` sehingga setiap build baru naik otomatis; rilis lama tidak boleh menimpa `apk-latest`. Jangan rerun workflow debug historis. Bila Android menolak upgrade dari APK debug lama, ekspor/cadangkan pengaturan lokal dan pastikan akses login sebelum menghapus APK lama satu kali. Setelah APK permanen terpasang, update dari rilis permanen berikutnya menggunakan sertifikat yang sama. Simpan cadangan keystore dan sandi secara aman; jangan pernah membuat kunci pengganti atau commit material rahasia ke repository publik.
- APK owner membuka `/admin.html`; APK customer membuka halaman pemesanan. Isinya selalu terbaru karena memuat website langsung.
- Notifikasi saat app tertutup: Web Push tidak jalan di APK pembungkus. Untuk notifikasi background, owner install via Chrome → menu ⋮ → *Install app* (PWA). APK tetap berbunyi & notifikasi saat dibuka.

## Mode multi-device (beberapa HP dalam satu outlet)
- Semua perangkat membuka URL Worker yang sama. Data pesanan, layanan, status, dan laporan tersimpan di D1 sehingga bukan bergantung pada penyimpanan lokal HP.
- Jalankan `migrations/0002_multi_device.sql` ke D1 yang sama untuk menambahkan tabel `users` dan `sessions` (aman dijalankan berulang karena memakai `IF NOT EXISTS`). Data tabel lama tidak dihapus. Alternatif: jalankan ulang `schema.sql`.
- Pastikan secret `ADMIN_PASSWORD` sudah dibuat sebelum login pertama. Login pertama dengan username `owner` dan password dari secret tersebut akan membuat akun owner awal.
- Owner masuk ke `/admin.html` → tab **Akun** untuk membuat akun `admin` atau `cashier`. Gunakan akun berbeda pada masing-masing HP. Satu akun boleh dipakai di beberapa perangkat, tetapi lebih baik satu akun per petugas.
- Role owner: seluruh pengaturan, layanan, laporan, pesanan, dan manajemen akun. Role admin: operasional pesanan, layanan baca, dan laporan. Role kasir: melihat pesanan, memperbarui status, dan mengirim pesan WhatsApp AI.
- Password akun staf disimpan dalam bentuk hash PBKDF2-SHA256 dengan salt acak. Token sesi berlaku 7 hari dan tersimpan pada perangkat. Keluar dari aplikasi mengakhiri sesi perangkat tersebut. Menonaktifkan akun staf juga mencabut sesi aktifnya.
- Dashboard admin menyegarkan pesanan otomatis setiap 5 detik. Perangkat harus tersambung internet untuk melihat perubahan dari perangkat lain.

### Deploy perubahan
1. Commit dan push semua file ke GitHub.
2. Di Cloudflare D1, jalankan `migrations/0002_multi_device.sql` terhadap database `laundry` yang sama (jangan membuat database baru bila aplikasi sudah memakai D1).
3. Deploy Worker terbaru.
4. Buka `/admin.html`, login `owner` menggunakan password dari secret `ADMIN_PASSWORD`, lalu buat akun staf dari tab **Akun**.
5. Buka URL yang sama di HP owner, admin, dan kasir. Login memakai akun masing-masing.

Catatan: perubahan ini menambahkan autentikasi sesi dan akun staf. Setelah deploy pertama, jangan menghapus tabel `orders`, `services`, atau `settings`; data lama tetap dipertahankan.


## V02 — pemeriksaan kesiapan dan keamanan
- `npm run check` memeriksa sintaks Worker. `npm run test:v02` (Node 22.19+ dan dependensi terpasang) menguji login, role, sesi, migrasi, dan readiness memakai database SQLite sementara dengan adapter D1 lokal.
- `/api/health` mengembalikan HTTP 503 bila binding D1 belum siap, tabel inti belum tersedia, atau secret owner belum dikonfigurasi. Tidak mengubah database dan tidak mengembalikan nilai secret.
- Migrasi `0005_shop_baseline.sql` menyiapkan tabel toko yang sebelumnya dibuat otomatis. Tidak menghapus data.
- Untuk rilis baru: pastikan target D1 benar, backup jika ada data, migrasi berhasil, secret owner tersedia, dan token khusus Worker sudah terverifikasi. Jangan aktifkan Builds produksi tanpa persetujuan rilis.

## V07 — Fondasi marketplace (agen, kurir dan Super Admin)

Modul baru dipisah dari Owner Laundry dan toko lama. Halaman:
- `/superadmin.html` — persetujuan akun, penangguhan, tarif global/per toko, simulasi, audit.
- `/seller.html` — pendaftaran mandiri, status, profil satu toko per agen, tarif efektif setelah disetujui.
- `/courier.html` — pendaftaran, status, profil dan ketersediaan setelah disetujui.

**Aktivasi terkontrol:** halaman baru dapat dibuka tetapi semua API marketplace menolak akses sampai `MARKET_ENABLED=true`, autentikasi terkonfigurasi dan tabel D1 tersedia. Selalu cadangkan D1 (Time Travel/bookmark), uji lokal, verifikasi target, lalu jalankan hanya migrasi aditif `0006_marketplace_foundation.sql` terhadap DB QR Laundry. Jangan reset/menghapus tabel lama. Periksa `/api/market/health` (HTTP 200 jika enabled/configured/schema true) serta `/api/health` lama.

Runtime Settings Cloudflare Worker (bukan build variable):
- `MARKET_AUTH_KEY` — Secret acak 32 byte sebagai 64 karakter hex. Digunakan sebagai pepper untuk PBKDF2 dan autentikasi sesi. Jangan pernah commit/kirim ke chat. **Pertahankan kunci ini**; menggantinya membuat hash password agen/kurir dan sesi lama tidak dapat digunakan (akan perlu proses pemulihan/reset akun yang belum dibuat pada V07). Cadangkan secara privat melalui prosedur pengelola.
- Pilihan standar: `MARKET_ADMIN_PASSWORD` Secret baru yang berbeda dari `ADMIN_PASSWORD`, 16–128 karakter. Login username `superadmin`.
- Sesuai keputusan pemilik 27 Desember 2026: gunakan sandi Owner yang telah ada dengan variable `MARKET_USE_OWNER_PASSWORD=true` secara eksplisit; tidak perlu menyalin nilai `ADMIN_PASSWORD` atau membuat password terpisah. Username tetap `superadmin`. Sandi ini kini juga bisa membuka Super Admin; jangan dibagikan kepada staf. Sesi Owner Laundry tetap tidak diterima di API marketplace. Mengganti sandi Owner membatalkan sesi Super Admin dalam mode ini.
- `MARKET_ENABLED=true` hanya setelah konfigurasi, migrasi dan pengujian. Untuk menutup modul marketplace gunakan false; fitur lama tetap berjalan. Jangan mengganti variabel/binding proyek lain.

Alur: agen/kurir daftar dengan username dan password masing-masing (min. 12 karakter). Status pending; login untuk melihat status/profil sendiri. Super Admin menyetujui atau menolak; pengguna login ulang sesudah perubahan status. Agen aktif tetap terbatas pada satu toko sendiri. Kurir aktif dapat mengubah kesiapan; belum ada tugas pengiriman (V09). Super Admin memilih mode komisi saja/ongkir saja/kombinasi. Tarif awal kosong; toko mewarisi tarif global atau mendapat override sendiri, revisi terlindung dari penulisan basi. Komisi disimpan sebagai basis point (5% = 500); nominal integer rupiah. Simulasi tidak membuat order, menagih, atau mencairkan uang. V08 baru menambahkan katalog produk multi-agen dan checkout, V09 pekerjaan laundry dan tugas kurir, V10 APK agen/kurir.

Tes sebelum rilis: `npm run check && npm run test:v02 && npm run test:v07 && npx wrangler deploy --dry-run`. V07 tes mencakup database lama, isolasi akun/ID tenant, pembatas laju dan sesi, persetujuan, ketiga mode biaya, override dan revisi. Untuk staging gunakan D1 lokal, secret fiktif, dan jangan memakai data produksi. Pada Workers Free batas WebCrypto terverifikasi 100k; password agen/kurir menggunakan salt + keyed pepper domain-terpisah. Lakukan evaluasi KDF, kebijakan pemulihan password, anti-abuse/rate limit dan biaya host sebelum peluncuran marketplace massal.

## V08 — Marketplace multi-toko (COD)

- **Super Admin:** `/superadmin.html`, menyetujui agen, mengatur tarif umum/khusus toko dan melihat laporan marketplace.
- **Agen:** `/seller.html`, kelola profil, produk, foto, harga, stok, pesanan dan laporan setelah disetujui.
- **Pembeli:** `/marketplace.html`, daftar/login pembeli, cari produk, keranjang per toko, tinjau total COD, ambil sendiri/pengantaran manual, lihat riwayat.
- **Laundry lama** dan toko lama tidak dipindah atau diganti. APK lama tetap memakai URL semula.
- Aktifkan hanya setelah migrasi `0007_marketplace_commerce.sql` berhasil, `MARKET_ENABLED=true` serta konfigurasi V07 tetap berlaku, dan Worker variable `MARKET_V08_ENABLED=true`. Nonaktifkan flag V08 untuk menghentikan API pesanan tanpa merusak V07. Cadangkan DB sebelum perubahan. Jalankan `npm run test:v08`, V02/V07, dan dry-run Worker.
- Sebelum pesanan dapat dibuat, tetapkan tarif dari Super Admin. COD tercatat setelah penjual menyerahkan barang dan menerima uang; laporan bukan pencairan saldo. Stok dikurangi saat order dan dikembalikan saat batal. Ongkir berupa tarif konfigurasi, belum pelacakan atau penugasan kurir. Jangan membuat pesanan produksi fiktif; gunakan lingkungan lokal untuk pengujian.

## V12.2 — Katalog QR Market dan foto Agen
- Pelanggan: buka `/marketplace.html` (dari APK lama pilih **Buka marketplace**). Katalog dua kolom di HP, pencarian, kategori berdasarkan produk aktif, foto, keterangan, stok dan keranjang per toko. Halaman utama tetap menampilkan toko lama; pratinjau produk marketplace mengarah ke katalog multi-agen. Keranjang kedua sistem tidak dicampur.
- Agen aktif: `/seller.html` → **Produk** → **Tambah produk** / **Edit produk**. Pilih satu foto JPEG/PNG/WebP dari galeri atau file (maksimal 15 MB awal, dikompres ke maksimal 96 KB), lihat pratinjau, isi nama/kategori/deskripsi/harga/stok, pilih tampil/disembunyikan dan simpan. Foto lama dapat diganti; bila upload gagal setelah produk tersimpan, edit produk untuk mengulang upload. Foto tersembunyi hanya dapat dilihat melalui endpoint Agen yang terotorisasi.
- Menu **Toko** memuat nama, nomor telepon, wilayah, alamat dan deskripsi toko; persetujuan/tarif masih diatur Super Admin. Agen tidak mempunyai menu laundry. Tidak ada perubahan paket APK, signature, database, pembayaran COD atau Midtrans Sandbox.
- Android memakai APK permanen yang ada. Tutup/buka untuk memuat halaman baru; jika perlu perbarui Android System WebView. Pengujian file picker native pada HP fisik tetap diperlukan.
