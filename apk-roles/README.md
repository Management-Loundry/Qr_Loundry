# V10 – QR Laundry Agen dan Kurir

Dua aplikasi Android online terpisah, menggunakan halaman produksi QR Laundry yang
telah aktif. WebView aman tanpa jembatan native, tanpa perubahan backend atau database.

| APK | Android package | Halaman | Ikon |
|---|---|---|---|
| laundry-seller.apk | com.laundry.seller | /seller.html | Hijau, toko |
| laundry-courier.apk | com.laundry.courier | /courier.html | Biru, pengiriman |

Unduh dari https://github.com/Management-Loundry/Qr_Loundry/releases/tag/apk-roles-latest
setelah rilis berhasil. Instal Android 6+ dengan System WebView yang mutakhir dan internet.
Daftar atau masuk menggunakan akun Agen/Kurir yang ada di marketplace.
Super Admin harus menyetujui akun; kurir mengatur profil wilayah dan ketersediaan.
Agen dapat menggunakan pemilih foto sistem; tidak ada izin penyimpanan luas.
Dialog login, JavaScript, foto produk, dan fitur transaksi tetap disediakan portal.

Pembungkus online, bukan aplikasi offline. Tidak menyimpan password di native;
sesi login dikendalikan oleh frontend dan server. Notifikasi push saat aplikasi tertutup
belum diaktifkan; aplikasi tidak meminta izin notifikasi. GPS dan kamera langsung juga bukan
fitur V10. Nama, ikon dan package dibedakan; sertifikat QR Laundry yang sudah disimpan di GitHub
Secrets dipakai ulang. Jangan mengganti keystore, fingerprint, package atau menurunkan versionCode.

## Build

GitHub Actions **Build APK Agen & Kurir (V10)** mengompilasi Java 8 dengan JDK 21
dan Android SDK API 35/build-tools 35.0.0, minSdk 23. PR menguji kompilasi/paket tanpa
mengakses rahasia. Push ke main menandatangani kedua APK memakai secret yang ada,
memverifikasi package, label, launcher, versi, izin INTERNET saja, zipalign, v2 signature,
dan fingerprint sertifikat yang sama dengan `apk/signing-cert.sha256`.
Rilis otomatis terpisah (`apk-roles-latest`); rilis `apk-latest` Owner/Customer
tidak ditimpa. Build tidak menggunakan npm, Gradle, atau kode native Bluetooth lama.

Untuk build lokal unsigned (Android SDK dan JDK telah terpasang):
```sh
APK_ROLES_VERSION_CODE=10001 APK_ROLES_VERSION_NAME=10.0.1 bash apk-roles/build.sh
```
Jangan membagikan unsigned APK sebagai rilis permanen.

## Uji perangkat

1. Pastikan APK Owner/Customer lama tetap terpasang.
2. Unduh dan instal kedua APK yang bertanda tangan dari rilis V10, bukan unsigned.
3. Pastikan ikon dan nama berbeda. Masuk dengan akun peran sesuai dan uji navigasi,
   foto produk Agen, order COD, klaim tugas, serah terima Kurir.
4. Uji pembaruan berikutnya tanpa menghapus APK lama; versionCode wajib naik dan
   fingerprint sertifikat tetap. Belum diuji fisik pada saat kode dibuat.
