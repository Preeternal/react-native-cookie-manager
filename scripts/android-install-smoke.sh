#!/usr/bin/env bash
set -euo pipefail

SMOKE_KIND="${1:?Expected expo or react-native}"
SMOKE_APP_DIR="${2:?Expected app directory}"
SMOKE_LOG_DIR="${3:?Expected diagnostics directory}"
SMOKE_METRO_PID=''
SMOKE_ATTEMPTS="${SMOKE_ATTEMPTS:-60}"

case "$SMOKE_KIND" in
  expo|react-native) ;;
  *) echo "Unknown smoke kind: $SMOKE_KIND" >&2; exit 1 ;;
esac

mkdir -p "$SMOKE_LOG_DIR"
cd "$SMOKE_APP_DIR"
export CI=1

cleanup() {
  local result=$?
  trap - EXIT
  adb logcat -d -v brief > "$SMOKE_LOG_DIR/logcat.log" 2>&1 || true
  if [[ -n "$SMOKE_METRO_PID" ]]; then
    kill "$SMOKE_METRO_PID" 2>/dev/null || true
    wait "$SMOKE_METRO_PID" 2>/dev/null || true
  fi
  if [[ "$result" -ne 0 ]]; then
    cat "$SMOKE_LOG_DIR/metro.log" "$SMOKE_LOG_DIR/logcat.log" >&2
  fi
  exit "$result"
}
trap cleanup EXIT

adb reverse tcp:8081 tcp:8081
adb logcat -c
if [[ "$SMOKE_KIND" == expo ]]; then
  # run:android --no-bundler creates its own URL builder and otherwise
  # advertises the runner's LAN address despite Metro's --localhost flag.
  # Use the same adb-reversed endpoint for launch and manifest asset URLs.
  export EXPO_PACKAGER_PROXY_URL=http://127.0.0.1:8081
  node node_modules/expo/bin/cli start --dev-client --localhost --port 8081 > "$SMOKE_LOG_DIR/metro.log" 2>&1 &
else
  node node_modules/react-native/cli.js start --host 127.0.0.1 --port 8081 > "$SMOKE_LOG_DIR/metro.log" 2>&1 &
fi
SMOKE_METRO_PID=$!

SMOKE_METRO_READY=0
for ((attempt = 0; attempt < SMOKE_ATTEMPTS; attempt++)); do
  if ! kill -0 "$SMOKE_METRO_PID" 2>/dev/null; then
    echo 'Metro exited before becoming ready' >&2
    exit 1
  fi
  if curl --fail --silent --max-time 2 http://127.0.0.1:8081/status > "$SMOKE_LOG_DIR/metro-status.log" &&
    grep -Fq 'packager-status:running' "$SMOKE_LOG_DIR/metro-status.log"; then
    SMOKE_METRO_READY=1
    break
  fi
  sleep 1
done
if [[ "$SMOKE_METRO_READY" -ne 1 ]]; then
  echo 'Metro did not become ready' >&2
  exit 1
fi

if [[ "$SMOKE_KIND" == expo ]]; then
  npx --no-install expo run:android --variant debug --no-bundler 2>&1 | tee "$SMOKE_LOG_DIR/build.log"
else
  npx --no-install react-native run-android --no-packager --active-arch-only 2>&1 | tee "$SMOKE_LOG_DIR/build.log"
fi

for ((attempt = 0; attempt < SMOKE_ATTEMPTS; attempt++)); do
  # Read a file instead of piping into grep -q: pipefail would treat adb's
  # SIGPIPE as a failed check when grep stops after finding a marker.
  adb logcat -d -v brief > "$SMOKE_LOG_DIR/logcat.log"
  if grep -Fq 'COOKIE_MANAGER_NATIVE_SMOKE=FAIL' "$SMOKE_LOG_DIR/logcat.log"; then
    echo 'Native cookie round trip failed' >&2
    exit 1
  fi
  if grep -Fq 'COOKIE_MANAGER_NATIVE_SMOKE=PASS' "$SMOKE_LOG_DIR/logcat.log"; then
    echo 'Native cookie round trip passed'
    exit 0
  fi
  sleep 2
done
echo 'No native smoke result within the deadline' >&2
exit 1
