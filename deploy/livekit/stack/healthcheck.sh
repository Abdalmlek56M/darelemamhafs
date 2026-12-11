#!/usr/bin/env bash
# Health of the media stack. Exit 0 only when all three parts answer. Prints no secrets.
set -uo pipefail
ok=1
check() { if eval "$2" >/dev/null 2>&1; then echo "OK    $1"; else echo "FAIL  $1"; ok=0; fi; }
sleep "${HEALTH_WAIT:-5}"
check "redis answers"            "docker exec \$(docker ps -qf name=dar-livekit-redis) redis-cli ping | grep -q PONG"
check "livekit signaling (7880)" "curl -fsS --max-time 5 http://127.0.0.1:7880/"
check "egress health (8080)"     "curl -fsS --max-time 5 http://127.0.0.1:8080/"
check "livekit metrics (6789)"   "curl -fsS --max-time 5 http://127.0.0.1:6789/metrics"
[ "$ok" = 1 ] && echo HEALTH_OK || exit 1
