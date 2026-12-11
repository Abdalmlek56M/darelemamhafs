#!/usr/bin/env bash
# Acceptance load test for the media stack, using the official `lk load-test` tool. Documented in README.md.
# NEVER point this at production while a real class is running: it opens many fake participants.
#   run-load-test.sh --url wss://<media-host> --scenario listeners|screen-mics|two-rooms [--duration 10m] [--yes-i-am-on-a-test-window]
# Keys are read from the environment (LIVEKIT_API_KEY / LIVEKIT_API_SECRET) or /etc/dar/livekit.env; never printed.
set -euo pipefail
URL=""; SCENARIO=""; DURATION="10m"; CONFIRM=0
while [ "$#" -gt 0 ]; do
  case "$1" in
  --url) URL="$2"; shift ;;
  --scenario) SCENARIO="$2"; shift ;;
  --duration) DURATION="$2"; shift ;;
  --yes-i-am-on-a-test-window) CONFIRM=1 ;;
  *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done
[ -n "$URL" ] && [ -n "$SCENARIO" ] || { sed -n 2,6p "$0"; exit 2; }
command -v lk >/dev/null 2>&1 || { echo "Install the LiveKit CLI first (https://github.com/livekit/livekit-cli): the 'lk' command." >&2; exit 1; }
[ "$CONFIRM" = 1 ] || { echo "REFUSED: pass --yes-i-am-on-a-test-window to confirm no real class is running." >&2; exit 2; }
if [ -z "${LIVEKIT_API_KEY:-}" ] && [ -r /etc/dar/livekit.env ]; then set -a; . /etc/dar/livekit.env; set +a; fi
[ -n "${LIVEKIT_API_KEY:-}" ] && [ -n "${LIVEKIT_API_SECRET:-}" ] || { echo "LIVEKIT_API_KEY/SECRET missing." >&2; exit 1; }

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="${LOADTEST_OUT:-./loadtest-$STAMP}"; mkdir -p "$OUT"
ROOM="zz-loadtest-$STAMP"
common=(--url "$URL" --api-key "$LIVEKIT_API_KEY" --api-secret "$LIVEKIT_API_SECRET" --duration "$DURATION" --num-per-second 3)

# Host metrics while the test runs (CPU, NIC, free disk): one line per 5 s.
( while :; do printf '%s cpu_idle=%s load=%s\n' "$(date +%T)" "$(top -bn1 | awk '/Cpu\(s\)/{print $8}')" "$(cut -d' ' -f1 /proc/loadavg)"; sleep 5; done ) >"$OUT/host-metrics.log" 2>&1 &
METRICS_PID=$!
trap 'kill "$METRICS_PID" 2>/dev/null || true' EXIT

case "$SCENARIO" in
listeners)   # 1 publisher (teacher: audio+video) + 30 listeners
  lk load-test "${common[@]}" --room "$ROOM" --audio-publishers 1 --video-publishers 1 --subscribers 30 ;;
screen-mics) # teacher camera+screen-sized video + 5 open microphones + 30 listeners
  lk load-test "${common[@]}" --room "$ROOM" --audio-publishers 5 --video-publishers 1 --subscribers 30 --video-resolution high ;;
two-rooms)   # the host must refuse or degrade gracefully; record what happens
  lk load-test "${common[@]}" --room "$ROOM-a" --audio-publishers 5 --video-publishers 1 --subscribers 30 &
  lk load-test "${common[@]}" --room "$ROOM-b" --audio-publishers 5 --video-publishers 1 --subscribers 30 &
  wait ;;
*) echo "Unknown scenario: $SCENARIO" >&2; exit 2 ;;
esac | tee "$OUT/lk-load-test-$SCENARIO.log"
echo "Results: $OUT   (compare with the acceptance gate in docs/27-livekit-recording.md)"
