#!/usr/bin/env bash
# Verify role, version, release flags before secrets are made available.
set -euo pipefail
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
AAPT="$(find "$SDK/build-tools" -mindepth 2 -maxdepth 2 -name aapt | sort -V | tail -n 1)"
[[ -x "$AAPT" ]]
for app in customer owner seller courier; do
  file="$app"
  [[ "$app" != seller ]] || file=agent
  apk=".build/unsigned/laundry-$file.apk"
  test -s "$apk"
  badging="$("$AAPT" dump badging "$apk")"
  package="$(printf '%s\n' "$badging" | sed -n '1p')"
  [[ "$package" == *"name='com.laundry.$app'"* && "$package" == *"versionCode='$APK_VERSION_CODE'"* && "$package" == *"versionName='$APK_VERSION_NAME'"* ]] || { echo "Package/versi tidak valid: $app"; exit 1; }
  [[ "$badging" != *"application-debuggable"* ]] || { echo "Debuggable: $app"; exit 1; }
  if [[ "$app" == owner ]]; then
    [[ "$badging" == *"role_launcher.xml"* ]] || { echo "Ikon Owner tidak memakai drawable baru"; exit 1; }
  fi
  if [[ "$app" == seller || "$app" == courier ]]; then
    [[ "$badging" != *"android.permission.BLUETOOTH_CONNECT"* ]] || { echo "Izin Bluetooth tidak diperlukan: $app"; exit 1; }
  fi
  echo "PASS: $file ($package)"
done
