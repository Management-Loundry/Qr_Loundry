# V11 — Keuangan dan Midtrans Sandbox

## Penggunaan
- COD tetap merupakan satu-satunya pembayaran pesanan asli. Super Admin membuka menu **Keuangan marketplace**, **Pendapatan kurir**, dan **Pembayaran uji**. Agen aktif melihat catatan toko sendiri; kurir aktif melihat imbalan tugas sendiri.
- Laporan adalah akrual dari data transaksi selesai. Tidak menyatakan dana masuk rekening, saldo dapat ditarik, atau status pencairan. Komisi/ongkir/imbalan menggunakan snapshot saat pesanan dibuat; perubahan tarif tidak mengubah histori.
- Hak penjual = subtotal − komisi; komisi + ongkir = biaya platform sebelum imbalan kurir; bagian platform = komisi + ongkir − imbalan kurir. Tugas marketplace terkirim sebelum konfirmasi COD oleh penjual belum diakui sebagai imbalan layak. Tugas laundry dibedakan per penjemputan/pengantaran dengan sumber biaya Owner laundry. Pengiriman manual lama tanpa kurir teratribusi dilaporkan terpisah.
- Pencairan otomatis belum diimplementasikan. Jangan membayar hanya berdasarkan angka laporan.

## Aktivasi dan verifikasi
1. Buat cadangan D1 sebelum migrasi. Jalankan 0009_marketplace_finance.sql secara aditif; tidak ada UPDATE/DELETE data lama.
2. Deploy Worker dari main setelah CI; pertahankan secret, binding, dan flag sebelumnya. Set `MARKET_V11_ENABLED=true`.
3. `GET /api/market/v11/health` harus lapor schema/enabled/ok true; `sandbox_configured=false` sampai kedua secret tersedia. Gateway hanya menyediakan nominal Rp1.000–Rp10.000.000 dan Super Admin terautentikasi.
4. Di dashboard Midtrans pilih lingkungan **Sandbox**, lalu Settings → Access Keys. Siapkan **Server Key Sandbox** dan **Signature Secret Key Sandbox**. Masukkan masing-masing sebagai Worker **Secret**, dengan nama `MIDTRANS_SANDBOX_SERVER_KEY` dan `MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY`. Jangan memasukkan key production, menyimpan di kode/repo, atau membagikan melalui chat. Kunci tersebut berbeda; Signature Secret Key digunakan untuk tanda tangan webhook sejak 28 Oktober 2026.
5. Atur Payment Notification URL Sandbox: `https://qr-loundry.donyfar90.workers.dev/api/market/v11/webhook/midtrans`. Jika memakai akun Sandbox yang sudah digunakan sistem lain, verifikasi dulu dampak perubahan URL; gunakan akun Sandbox khusus aplikasi ini.
6. Buka Super Admin → Pembayaran uji → buat sesi → buka Midtrans Sandbox dan ikuti panduan metode/simulator sandbox resmi (jangan memakai kartu/rekening sungguhan). Cek status pada menu yang sama. Data uji menggunakan ID QRTEST- dan tabel tersendiri; tidak mengubah pesanan asli, stok, kurir, COD, atau hak komisi.
7. Status notifikasi harus lolos SHA-512 dan pencocokan GET Status API (order, amount, mata uang apabila tersedia, identitas transaksi serta fraud status untuk keberhasilan); webhook yang berulang tidak menduplikasi sesi. Capture dianggap belum settlement. Jika koneksi pembuatan terputus, sesi unknown; periksa dashboard provider, jangan otomatis buat ulang. Gateway hanya menggunakan dua domain Sandbox Midtrans. Uji unit memakai mock; pengujian jaringan Sandbox sesungguhnya wajib sesudah key tersedia. Jika mode V11 perlu dinonaktifkan, set flag false; jangan menghapus tabel.
8. APK lama tidak dibangun ulang; menu ditambahkan di web yang dimuat APK Agen/Kurir. Jika tidak tampil, tutup dan buka kembali aplikasi.

Dokumentasi resmi: [Snap](https://docs.midtrans.com/reference/create-snap-transaction), [Status](https://docs.midtrans.com/reference/get-transaction-status), [Access Keys](https://docs.midtrans.com/docs/access-keys), [status transaksi](https://docs.midtrans.com/reference/transaction-status).

## Rencana setelah akun merchant dan prosedur resmi tersedia (belum aktif)
- Verifikasi model bisnis, kontrak merchant dan ketentuan provider untuk marketplace/pembagian dana; konfirmasi biaya, pajak, metode settlement, refund, sengketa/chargeback, serta pihak penanggung ongkir.
- Adakan rekening bisnis resmi dan onboarding/validasi identitas serta rekening tiap penerima yang memenuhi syarat; verifikasi kepemilikan, minimalkan data sensitif, audit akses dan perubahan rekening.
- Buat ledger debit/kredit immutable yang membedakan pesanan, konfirmasi tunai, biaya, dana settle, reserve/refund, dana tersedia, dan pencairan. Rekonsiliasi terhadap laporan provider/bank. Perlukan persetujuan berjenjang dan risiko, API idempoten, batas nominal, serta audit; tidak menggunakan angka akrual langsung untuk transfer.
- Sandbox end-to-end untuk pembayaran, refund, dispute, settlement, payout gagal/ulang, dan rekonsiliasi. Production hanya setelah persetujuan pemilik, onboarding merchant, penilaian keamanan, penerimaan hasil uji dan penetapan prosedur resmi. Tidak mengaktifkan pencairan otomatis pada V11.
