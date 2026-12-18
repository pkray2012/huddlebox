#!/usr/bin/env bash
# Smoke test of the TV app on an Android TV emulator (run by CI).
# Installs the APK, opens it, joins three "phones" from the host with a headless
# browser, starts Jetstorm, then checks the remote's Back key. Screenshots are
# saved in android/scripts/out/ and printed to the log as base64.
set -euo pipefail
APK=$(realpath "${1:-android/party-hub-debug.apk}")
cd "$(dirname "$0")"
OUT=out; mkdir -p $OUT
PKG=com.tayyabtamboli.partyhub

shot() {
  adb exec-out screencap -p > "$OUT/$1.png"
  echo "::group::screenshot $1 (base64)"; base64 -w 0 "$OUT/$1.png"; echo; echo "::endgroup::"
}

adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != "1" ]; do sleep 1; done'
adb install -r "$APK"
adb logcat -c
adb shell am start -n $PKG/hub.tv.MainActivity
sleep 12
adb logcat -d -s PartyHub:V | tail -5
adb forward tcp:8080 tcp:8080
echo "join.json: $(curl -s localhost:8080/join.json)"
shot 1-menu-empty

# Three phones join from the host, the host picks Jetstorm.
node phones.cjs http://localhost:8080 &
PHONES=$!
sleep 25
shot 2-in-game
adb shell input keyevent KEYCODE_DPAD_CENTER   # OK on the remote starts the match
sleep 6
shot 3-match
adb shell input keyevent KEYCODE_BACK
sleep 1
shot 4-back-once
adb shell input keyevent KEYCODE_BACK
sleep 3
shot 5-menu-after-back
wait $PHONES || true

echo "::group::WebView console"
adb logcat -d | grep -iE "chromium|console|PartyHub|AndroidRuntime" | tail -60 || true
echo "::endgroup::"
# Fail if the app crashed.
if adb logcat -d | grep -q "FATAL EXCEPTION"; then echo "App crashed"; exit 1; fi
adb shell pidof $PKG >/dev/null || { echo "App is not running"; exit 1; }
echo "Smoke test passed"
