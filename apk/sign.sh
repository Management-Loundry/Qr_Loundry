#!/usr/bin/env bash
# Tanda tangani output release dengan sertifikat permanen QR Laundry.
# Rahasia hanya tersedia pada tahap ini, tidak pada npm/Gradle.
set -euo pipefail
umask 077
ROOT="$PWD"
: "${APK_SIGNING_KEYSTORE:?APK_SIGNING_KEYSTORE belum diisi di Actions Secrets}"
: "${APK_SIGNING_PASSWORD:?APK_SIGNING_PASSWORD belum diisi di Actions Secrets}"
: "${APK_VERSION_CODE:?APK_VERSION_CODE belum diisi}"
: "${APK_VERSION_NAME:?APK_VERSION_NAME belum diisi}"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
[[ -d "$SDK/build-tools" ]] || { echo "Android SDK build-tools tidak tersedia"; exit 1; }
SIGNER="$(find "$SDK/build-tools" -mindepth 2 -maxdepth 2 -name apksigner | sort -V | tail -n 1)"
[[ -x "$SIGNER" ]] || { echo "apksigner tidak ditemukan"; exit 1; }
TOOLS="$(dirname "$SIGNER")"
TEMP="$(mktemp -d "${RUNNER_TEMP:-/tmp}/laundry-sign.XXXXXX")"
trap 'rm -rf "$TEMP"' EXIT
printf '%s' "$APK_SIGNING_KEYSTORE" | base64 --decode > "$TEMP/release.p12"
unset APK_SIGNING_KEYSTORE
EXPECTED="$(tr -d '[:space:]' < "$ROOT/apk/signing-cert.sha256")"
[[ "$EXPECTED" =~ ^[a-f0-9]{64}$ ]] || { echo "Fingerprint sertifikat tidak valid"; exit 1; }
ACTUAL="$(keytool -exportcert -alias laundry-release -keystore "$TEMP/release.p12" -storepass:env APK_SIGNING_PASSWORD | sha256sum | cut -d' ' -f1)"
[[ "$ACTUAL" == "$EXPECTED" ]] || { echo "Sertifikat salah: jangan mengganti keystore permanen!"; exit 1; }
mkdir -p "$ROOT/out"
rm -f "$ROOT/out/laundry-customer.apk" "$ROOT/out/laundry-owner.apk" "$ROOT/out/laundry-agent.apk" "$ROOT/out/laundry-courier.apk"
for app in customer owner seller courier; do
  file="$app"
  [[ "$app" != seller ]] || file=agent
  INPUT="$ROOT/.build/unsigned/laundry-$file.apk"
  OUTPUT="$ROOT/out/laundry-$file.apk"
  test -s "$INPUT"
  "$TOOLS/zipalign" -P 16 -f 4 "$INPUT" "$TEMP/aligned.apk"
  "$SIGNER" sign --ks "$TEMP/release.p12" --ks-key-alias laundry-release \
    --ks-pass env:APK_SIGNING_PASSWORD --key-pass env:APK_SIGNING_PASSWORD \
    --out "$OUTPUT" "$TEMP/aligned.apk"
  "$TOOLS/zipalign" -c -P 16 4 "$OUTPUT"
  "$SIGNER" verify --verbose --print-certs "$OUTPUT" > "$TEMP/verification.txt"
  grep -E '^(Verifies|Verified using v[123]|Number of signers:|.*certificate SHA-256 digest:)' "$TEMP/verification.txt"
  DIGEST="$(sed -nE 's/^.*certificate SHA-256 digest:[[:space:]]*([[:xdigit:]:]+)[[:space:]]*$/\1/p' "$TEMP/verification.txt" | tr -d ':' | tr '[:upper:]' '[:lower:]' | sort -u)"
  grep -qx 'Number of signers: 1' "$TEMP/verification.txt" || { echo "APK harus memiliki satu penandatangan"; exit 1; }
  if [[ "$DIGEST" != "$EXPECTED" ]]; then
    printf 'Fingerprint APK tidak cocok (diharapkan %s; terdeteksi %s)\n' "$EXPECTED" "$DIGEST"
    exit 1
  fi
  BADGING="$("$TOOLS/aapt" dump badging "$OUTPUT")"
  PACKAGE="$(printf '%s\n' "$BADGING" | sed -n '1p')"
  [[ "$PACKAGE" == *"name='com.laundry.$app'"* && "$PACKAGE" == *"versionCode='$APK_VERSION_CODE'"* && "$PACKAGE" == *"versionName='$APK_VERSION_NAME'"* ]] || { echo "ID paket atau versi APK salah"; exit 1; }
  [[ "$BADGING" != *"application-debuggable"* ]] || { echo "APK masih debuggable"; exit 1; }
  printf 'VERIFIED: %s versionCode=%s versionName=%s SHA256=%s\n' "com.laundry.$app" "$APK_VERSION_CODE" "$APK_VERSION_NAME" "$DIGEST"
  rm -f "$TEMP/aligned.apk"
done
ls -lh "$ROOT/out/"*.apk
