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
    # Badging tidak selalu mencantumkan path ikon vektor. Cocokkan ID resource
    # drawable pada manifest APK yang sudah dikompilasi, termasuk roundIcon.
    python3 - "$AAPT" "$apk" <<'PY'
import re, subprocess, sys
aapt, apk = sys.argv[1:]
resources = subprocess.check_output([aapt, 'dump', 'resources', apk], text=True)
manifest = subprocess.check_output([aapt, 'dump', 'xmltree', apk, 'AndroidManifest.xml'], text=True)
ids = set(re.findall(r'\b(0x[0-9a-fA-F]{8})\s+\S*:drawable/role_launcher(?=[:\s]|$)', resources))
if not ids:
    raise SystemExit('Drawable role_launcher tidak ada pada APK Owner')
for attr in ('icon', 'roundIcon'):
    matches = re.findall(r'\bandroid:' + attr + r'\([^)]*\)=@(0x[0-9a-fA-F]{8})', manifest)
    if not set(matches) & ids:
        raise SystemExit('Manifest Owner tidak merujuk role_launcher: ' + attr)
print('PASS: Owner launcher dan roundIcon menggunakan resource vektor baru')
PY
  fi
  if [[ "$app" == seller || "$app" == courier ]]; then
    [[ "$badging" != *"android.permission.BLUETOOTH_CONNECT"* ]] || { echo "Izin Bluetooth tidak diperlukan: $app"; exit 1; }
  fi
  echo "PASS: $file ($package)"
done
