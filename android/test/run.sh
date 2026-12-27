#!/bin/bash
# Tests the welcome pages, dashboard, room list and editor on this phone's own Android runtime (Termux/PRoot). Usage: bash test/run.sh [folder for pictures]
A=$(cd "$(dirname "$0")/.." && pwd); T=${TOOLS:-/root/android-tools}; W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
OUT=${1:-$W/out}; mkdir -p "$OUT" "$W"/{sc,src,gen,data}; cd "$W" || exit 1
aapt2 compile --dir "$A/res" -o r.zip && aapt2 link -I $T/android.jar --manifest "$A/AndroidManifest.xml" --min-sdk-version 29 --target-sdk-version 34 --java gen -o r.apk r.zip || exit 1
cp -r "$A/src/com" src/; sed -i 's#https://codecollab-gcgs.onrender.com#http://127.0.0.1:5199#' src/com/codecollab/app/Screen.java
"${JAVAC:-/usr/lib/jvm/java-17-openjdk-arm64/bin/javac}" -nowarn --release 11 -encoding UTF-8 -cp "$T/android.jar:$(printf '%s:' "$A"/libs/*.jar)" -d sc $(find src gen -name '*.java') "$A"/test/*.java 2>&1 | grep -v ^Note
(cd sc && zip -qr ../sc.jar .); java -Xmx500m -cp $T/d8.jar com.android.tools.r8.D8 --min-api 29 --lib $T/android.jar --output shot.jar sc.jar "$A"/libs/*.jar 2>&1 | grep -i error
one() { env -u LD_PRELOAD CLASSPATH=$W/shot.jar ANDROID_DATA=$W/data timeout 90 /system/bin/app_process /system/bin com.codecollab.app.$1 "$W/r.apk" "$OUT" 2>&1; }
one RoomTest > "$W/room.txt" & one WelcomeTest > "$W/welcome.txt" & one ScreenTest; wait; cat "$W/room.txt" "$W/welcome.txt"
