#!/usr/bin/env bash
set -euo pipefail
: "${APK_ROLES_VERSION_CODE:?}"
: "${APK_ROLES_VERSION_NAME:?}"
file="$1"; role="$2"
case "$role" in seller) label='QR Laundry Agen';; courier) label='QR Laundry Kurir';; *) exit 1;; esac
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
TOOLS="$SDK/build-tools/35.0.0"
test -s "$file"
badging="$("$TOOLS/aapt" dump badging "$file")"
package="$(printf '%s\n' "$badging" | sed -n '1p')"
[[ "$package" == *"name='com.laundry.$role'"* && "$package" == *"versionCode='$APK_ROLES_VERSION_CODE'"* && "$package" == *"versionName='$APK_ROLES_VERSION_NAME'"* ]] || { echo "ID atau versi APK salah"; exit 1; }
grep -Fqx "application-label:'$label'" <<< "$badging" || { echo "Nama aplikasi salah"; exit 1; }
grep -Fqx "sdkVersion:'23'" <<< "$badging"
grep -Fqx "targetSdkVersion:'35'" <<< "$badging"
grep -Fq "launchable-activity: name='com.laundry.roles.RoleActivity'" <<< "$badging"
[[ "$badging" != *"application-debuggable"* ]] || { echo "APK masih debuggable"; exit 1; }
# Neither role needs location, Bluetooth, camera, storage or notification permission.
permissions="$("$TOOLS/aapt" dump permissions "$file" | sed -n "s/^uses-permission: name='\([^']*\)'.*/\1/p" | sort -u)"
# AAPT's permissions output may be either quoted or unquoted depending on tool version.
if [[ -z "$permissions" ]]; then
  permissions="$(printf '%s\n' "$badging" | sed -n "s/^uses-permission: name='\([^']*\)'.*/\1/p" | sort -u)"
fi
[[ "$permissions" == "android.permission.INTERNET" ]] || { printf 'Izin APK tidak sesuai: %s\n' "$permissions"; exit 1; }
printf 'PACKAGE VERIFIED: com.laundry.%s %s (versionCode %s), Android 6+, hanya INTERNET\n' "$role" "$APK_ROLES_VERSION_NAME" "$APK_ROLES_VERSION_CODE"
