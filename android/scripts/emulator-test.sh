#!/usr/bin/env bash
# Smoke test of the TV app on an Android TV emulator (run by CI).
# Installs the APK and opens it, then drive.cjs joins three headless "phones"
# from the host and checks the TV page inside the app's WebView over the
# DevTools protocol (debug builds allow it). Screenshots go to android/scripts/out/.
set -euo pipefail
APK=$(realpath "${1:-android/huddlebox-debug.apk}")
cd "$(dirname "$0")"
mkdir -p out
PKG=com.tayyabtamboli.huddlebox

adb wait-for-device
adb shell 'while [ "$(getprop sys.boot_completed)" != "1" ]; do sleep 1; done'
adb shell wm size
adb install -r "$APK"
adb logcat -c
adb shell am start -n $PKG/hub.tv.MainActivity
sleep 20
# On first boot Google Play services restarts itself, and Android kills apps that were
# using it, ours included. Open the app again if so. A real crash still fails the test below.
if [ -z "$(adb shell pidof $PKG | tr -d '\r')" ]; then
  echo "Android closed the app while Play services restarted; opening it again"
  adb shell am start -n $PKG/hub.tv.MainActivity
  sleep 10
fi
PID=$(adb shell pidof $PKG | tr -d '\r')
echo "App pid: $PID"
adb forward tcp:8080 tcp:8080
adb forward tcp:9222 localabstract:webview_devtools_remote_$PID
echo "join.json: $(curl -s localhost:8080/join.json)"

status=0
node drive.cjs || status=$?

echo "::group::App log"
timeout 60 adb logcat -d | grep -iE "chromium|Huddlebox|AndroidRuntime|FATAL" | tail -80 || true
echo "::endgroup::"
if timeout 60 adb logcat -d | grep -q "FATAL EXCEPTION"; then echo "App crashed"; status=1; fi
exit $status
