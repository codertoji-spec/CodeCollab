#!/bin/bash
# Builds CodeCollab.apk without Gradle. Needs android.jar and d8.jar in $TOOLS.
# libs/ holds the Socket.IO Java client and its dependencies, from Maven Central.
# Keep signing.jks: updates only install over the app if signed with the same key.
set -euo pipefail
cd "$(dirname "$0")"
TOOLS=${TOOLS:-/root/android-tools}
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
mkdir -p "$OUT"/{gen,classes,dex}

aapt2 compile --dir res -o "$OUT/res.zip"
aapt2 link -I "$TOOLS/android.jar" --manifest AndroidManifest.xml \
  --min-sdk-version 29 --target-sdk-version 34 --version-code 17 --version-name 2.15 \
  --java "$OUT/gen" -o "$OUT/app.apk" "$OUT/res.zip"

CP=$(printf '%s:' libs/*.jar)
find src "$OUT/gen" -name '*.java' -print0 | xargs -0 \
  "${JAVAC:-/usr/lib/jvm/java-17-openjdk-arm64/bin/javac}" --release 11 -encoding UTF-8 -cp "$TOOLS/android.jar:$CP" -d "$OUT/classes"
(cd "$OUT/classes" && zip -qr ../classes.jar .)
java -Xmx700m -cp "$TOOLS/d8.jar" com.android.tools.r8.D8 --release --min-api 29 \
  --lib "$TOOLS/android.jar" --output "$OUT/dex" "$OUT/classes.jar" libs/*.jar
(cd "$OUT/dex" && zip -q "$OUT/app.apk" classes*.dex)
zipalign -f 4 "$OUT/app.apk" "$OUT/aligned.apk"

if [ ! -f signing.jks ]; then
  keytool -genkeypair -keystore signing.jks -storepass android -alias app \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=CodeCollab"
fi
apksigner sign --ks signing.jks --ks-pass pass:android --out CodeCollab.apk "$OUT/aligned.apk"
rm -f CodeCollab.apk.idsig
apksigner verify --verbose CodeCollab.apk | head -5
ls -lh CodeCollab.apk
