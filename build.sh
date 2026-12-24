#!/usr/bin/env bash
# Builds a signed APK without Android Studio or Gradle (Ubuntu/Debian):
#   apt-get install aapt apksigner zipalign dalvik-exchange openjdk-21-jdk-headless
# Signing: KEYSTORE (path to .jks) and KEYSTORE_PASS. Android installs an update over the
# old version only if the key is the same. Never put the key into the repository.
set -euo pipefail
cd "$(dirname "$0")"
: "${KEYSTORE:?set KEYSTORE}" "${KEYSTORE_PASS:?set KEYSTORE_PASS}"
SDK="${ANDROID_JAR:-$HOME/.cache/bp-diary/android-14.jar}"
V=14-robolectric-10818077
if [ ! -s "$SDK" ]; then
  mkdir -p "$(dirname "$SDK")"
  curl -fL --retry 3 -o "$SDK.part" "https://repo1.maven.org/maven2/org/robolectric/android-all/$V/android-all-$V.jar"
  mv "$SDK.part" "$SDK"
fi
OUT="$(mktemp -d)"; trap 'rm -rf "$OUT"' EXIT
mkdir "$OUT/classes"
P=io/github/ventureriderua/bpdiary

javac -nowarn -encoding UTF-8 --release 8 -cp "$SDK" -d "$OUT/classes" app/src/$P/*.java 2>&1 | grep -vE 'Picked up|^warning|^[0-9]+ warnings?$|^Note:' || true
[ -f "$OUT/classes/$P/MainActivity.class" ]
(cd "$OUT/classes" && dalvik-exchange --dex --min-sdk-version=21 --output="$OUT/classes.dex" .)
aapt package -f -M app/AndroidManifest.xml -S app/res -A app/assets -I "$SDK" -F "$OUT/raw.apk"
(cd "$OUT" && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 "$OUT/raw.apk" "$OUT/aligned.apk"
mkdir -p dist
apksigner sign --min-sdk-version 21 --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out dist/bp-diary.apk "$OUT/aligned.apk"
rm -f dist/*.idsig
apksigner verify --min-sdk-version 21 --verbose dist/bp-diary.apk | grep -E '^Verifi|v[123] scheme'
(cd dist && sha256sum bp-diary.apk | tee bp-diary.apk.sha256)
