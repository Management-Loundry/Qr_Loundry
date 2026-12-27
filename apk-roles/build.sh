#!/usr/bin/env bash
# Build the two V10 role apps only. No dependency on the Owner/Customer project.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${APK_ROLES_VERSION_CODE:?APK_ROLES_VERSION_CODE wajib diisi}"
: "${APK_ROLES_VERSION_NAME:?APK_ROLES_VERSION_NAME wajib diisi}"
[[ "$APK_ROLES_VERSION_CODE" =~ ^[1-9][0-9]*$ ]] && (( APK_ROLES_VERSION_CODE <= 2100000000 )) || { echo "versionCode tidak valid"; exit 1; }
[[ "$APK_ROLES_VERSION_NAME" =~ ^10\.0\.[0-9]+$ ]] || { echo "versionName V10 tidak valid"; exit 1; }
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
TOOLS="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
[[ -f "$PLATFORM" && -x "$TOOLS/aapt2" && -x "$TOOLS/d8" && -x "$TOOLS/aapt" ]] || { echo "Android SDK API 35/Build Tools 35.0.0 belum tersedia"; exit 1; }
B="$ROOT/.build-roles"
rm -rf "$B"
mkdir -p "$B/classes" "$B/dex" "$B/unsigned"
SRC="$ROOT/apk-roles/src"
# Java 8 bytecode is desugared by the pinned Android SDK's D8.
javac -source 8 -target 8 -bootclasspath "$PLATFORM" -d "$B/classes" "$SRC/RoleActivity.java"
jar cf "$B/roles.jar" -C "$B/classes" .
"$TOOLS/d8" --min-api 23 --lib "$PLATFORM" --output "$B/dex" "$B/roles.jar"
test -s "$B/dex/classes.dex"
for role in seller courier; do
  dir="$B/$role"
  mkdir -p "$dir"
  sed -e "s/@PACKAGE@/com.laundry.$role/g" -e "s/@CODE@/$APK_ROLES_VERSION_CODE/g" -e "s/@VERSION@/$APK_ROLES_VERSION_NAME/g" \
    "$SRC/AndroidManifest.xml.in" > "$dir/AndroidManifest.xml"
  "$TOOLS/aapt2" compile --dir "$SRC/res/$role" -o "$dir/resources.zip"
  "$TOOLS/aapt2" link -I "$PLATFORM" --manifest "$dir/AndroidManifest.xml" \
    --min-sdk-version 23 --target-sdk-version 35 --version-code "$APK_ROLES_VERSION_CODE" \
    --version-name "$APK_ROLES_VERSION_NAME" -o "$B/unsigned/laundry-$role.apk" "$dir/resources.zip"
  python3 - "$B/unsigned/laundry-$role.apk" "$B/dex" <<'PY'
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import sys
apk, dex = sys.argv[1], Path(sys.argv[2])
with ZipFile(apk, 'a', compression=ZIP_DEFLATED) as z:
    for p in sorted(dex.glob('classes*.dex')):
        z.write(p, p.name)
with ZipFile(apk) as z:
    assert z.testzip() is None
    assert 'classes.dex' in z.namelist()
    assert 'AndroidManifest.xml' in z.namelist()
PY
  bash "$ROOT/apk-roles/verify-package.sh" "$B/unsigned/laundry-$role.apk" "$role"
done
ls -lh "$B/unsigned/"*.apk
