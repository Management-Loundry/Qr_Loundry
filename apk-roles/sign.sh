#!/usr/bin/env bash
# Reuse the QR Laundry certificate already pinned in apk/signing-cert.sha256.
# Never print credentials or write them to the repository.
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${APK_SIGNING_KEYSTORE:?APK_SIGNING_KEYSTORE belum diisi}"
: "${APK_SIGNING_PASSWORD:?APK_SIGNING_PASSWORD belum diisi}"
: "${APK_ROLES_VERSION_CODE:?}"
: "${APK_ROLES_VERSION_NAME:?}"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
TOOLS="$SDK/build-tools/35.0.0"
TEMP="$(mktemp -d "${RUNNER_TEMP:-/tmp}/laundry-roles-sign.XXXXXX")"
trap 'rm -rf "$TEMP"' EXIT
printf '%s' "$APK_SIGNING_KEYSTORE" | base64 --decode > "$TEMP/release.p12"
unset APK_SIGNING_KEYSTORE
EXPECTED="$(tr -d '[:space:]' < "$ROOT/apk/signing-cert.sha256")"
[[ "$EXPECTED" =~ ^[a-f0-9]{64}$ ]] || { echo "Fingerprint permanen tidak valid"; exit 1; }
ACTUAL="$(keytool -exportcert -alias laundry-release -keystore "$TEMP/release.p12" -storepass:env APK_SIGNING_PASSWORD | sha256sum | cut -d' ' -f1)"
[[ "$EXPECTED" == "$ACTUAL" ]] || { echo "Sertifikat salah — hentikan agar APK tetap bisa diperbarui."; exit 1; }
OUT="$ROOT/out-roles"; mkdir -p "$OUT"
rm -f "$OUT/laundry-seller.apk" "$OUT/laundry-courier.apk" "$OUT/SHA256SUMS.txt"
for role in seller courier; do
  input="$ROOT/.build-roles/unsigned/laundry-$role.apk"
  output="$OUT/laundry-$role.apk"
  test -s "$input"
  "$TOOLS/zipalign" -P 16 -f 4 "$input" "$TEMP/aligned.apk"
  "$TOOLS/apksigner" sign --ks "$TEMP/release.p12" --ks-key-alias laundry-release \
    --ks-pass env:APK_SIGNING_PASSWORD --key-pass env:APK_SIGNING_PASSWORD \
    --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false \
    --out "$output" "$TEMP/aligned.apk"
  "$TOOLS/zipalign" -c -P 16 4 "$output"
  "$TOOLS/apksigner" verify --verbose --print-certs "$output" > "$TEMP/verified.txt"
  grep -E '^(Verifies|Verified using v[123]|Number of signers:|.*certificate SHA-256 digest:)' "$TEMP/verified.txt"
  grep -Fqx 'Number of signers: 1' "$TEMP/verified.txt"
  grep -Fq 'Verified using v2 scheme (APK Signature Scheme v2): true' "$TEMP/verified.txt"
  DIGEST="$(sed -nE 's/^.*certificate SHA-256 digest:[[:space:]]*([[:xdigit:]:]+)[[:space:]]*$/\1/p' "$TEMP/verified.txt" | tr -d ':' | tr '[:upper:]' '[:lower:]' | sort -u)"
  [[ "$DIGEST" == "$EXPECTED" ]] || { echo "Fingerprint APK tidak cocok."; exit 1; }
  bash "$ROOT/apk-roles/verify-package.sh" "$output" "$role"
  printf 'SIGNED VERIFIED: com.laundry.%s SHA256 certificate=%s\n' "$role" "$DIGEST"
  rm -f "$TEMP/aligned.apk"
done
(cd "$OUT"; sha256sum laundry-seller.apk laundry-courier.apk > SHA256SUMS.txt; sha256sum -c SHA256SUMS.txt)
