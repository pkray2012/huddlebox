#!/usr/bin/env bash
# Smoke test of the TV app on an Android TV emulator (run by CI).
# Installs the APK and opens it, then drive.cjs joins three headless "phones"
# from the host and checks the TV page inside the app's WebView over the
# DevTools protocol (debug builds allow it). Screenshots go to android/scripts/out/.
set -euo pipefail
APK=$(realpath "${1:-android/party-hub-debug.apk}")
cd "$(dirname "$0")"
mkdir -p out
PKG=com.tayyabtamboli.partyhub

adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != "1" ]; do sleep 1; done'
adb shell wm size
adb install -r "$APK"
adb logcat -c
adb shell am start -n $PKG/hub.tv.MainActivity
sleep 10
PID=$(adb shell pidof $PKG | tr -d '\r')
echo "App pid: $PID"
adb forward tcp:8080 tcp:8080
adb forward tcp:9222 localabstract:webview_devtools_remote_$PID
echo "join.json: $(curl -s localhost:8080/join.json)"

status=0
node drive.cjs || status=$?

echo "::group::App log"
adb logcat -d | grep -iE "chromium|PartyHub|AndroidRuntime|FATAL" | tail -80 || true
echo "::endgroup::"
if adb logcat -d | grep -q "FATAL EXCEPTION"; then echo "App crashed"; status=1; fi
exit $status
