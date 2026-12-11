#!/usr/bin/env bash
# =============================================================================
# Dar LiveKit media stack installer (LiveKit server + Egress + Redis + optional TURN), self-hosted.
# Owner-run on the media host. Refuses without --enable-livekit-stack. Idempotent.
#
#   sudo bash deploy/livekit/stack/install-livekit-stack.sh --enable-livekit-stack \
#        [--replace-m0] [--open-media-ports] [--dry-run]
#
#   --replace-m0        stop and disable the M0 spike service (dar-livekit.service); it owns the same ports.
#                       Rollback (rollback-livekit-stack.sh) starts it again.
#   --open-media-ports  ufw allow the media ports (otherwise they are only printed; opening is an owner decision)
#   --dry-run           print what would happen, change nothing
# Never prints keys. No real hostnames are stored in git: they come from /etc/dar/livekit-stack.env.
# =============================================================================
set -euo pipefail

HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
STACK_DIR=/opt/dar-livekit
STACK_ENV=/etc/dar/livekit-stack.env
KEYS_ENV=/etc/dar/livekit.env
CONF_DIR=/etc/dar/livekit
ENABLED="${LIVEKIT_STACK_ENABLED:-0}"; REPLACE_M0=0; OPEN_PORTS=0; DRY=0

while [ "$#" -gt 0 ]; do
  case "$1" in
  --enable-livekit-stack) ENABLED=1 ;;
  --replace-m0) REPLACE_M0=1 ;;
  --open-media-ports) OPEN_PORTS=1 ;;
  --dry-run) DRY=1 ;;
  -h | --help) sed -n 2,14p "$0"; exit 0 ;;
  *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

if [ "$ENABLED" != "1" ]; then
  echo "REFUSED: pass --enable-livekit-stack to install the media stack (see deploy/livekit/README.md)." >&2
  exit 2
fi

run() { if [ "$DRY" = 1 ]; then echo "DRYRUN: $*"; else "$@"; fi; }
[ "$DRY" = 1 ] || [ "$(id -u)" -eq 0 ] || { echo "Run as root (sudo)." >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { echo "Docker is required (docker + compose plugin). Install it from your distribution's official Docker repository first." >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "The docker compose plugin is required." >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo "openssl is required." >&2; exit 1; }

echo "==> Preflight"
FREE_GB=$(df -BG --output=avail /var/lib 2>/dev/null | tail -1 | tr -dc '0-9' || echo 0)
[ "${FREE_GB:-0}" -ge 10 ] || echo "WARNING: only ${FREE_GB:-?} GB free under /var/lib; recordings need much more (see docs/27-livekit-recording.md)."
for port in 7880 7881 7882 6379; do
  if ss -lntup 2>/dev/null | grep -qE "[:.]${port}\b" && [ "$REPLACE_M0" != 1 ]; then
    echo "Port ${port} is already in use. If it is the M0 spike (dar-livekit.service), re-run with --replace-m0." >&2
    exit 1
  fi
done

echo "==> Directories and secrets"
run install -d -m 0755 "$STACK_DIR" "$CONF_DIR"
run install -d -m 0750 /var/lib/dar-recordings /var/lib/dar-recordings/raw /var/lib/dar-recordings/final
if [ ! -f "$KEYS_ENV" ] && [ "$DRY" != 1 ]; then
  (umask 077 && printf 'LIVEKIT_API_KEY=%s\nLIVEKIT_API_SECRET=%s\n' "$(openssl rand -hex 8)" "$(openssl rand -hex 24)" >"$KEYS_ENV")
  echo "    generated $KEYS_ENV (keys are not printed)"
fi
if [ ! -f "$STACK_ENV" ]; then
  run install -m 0640 "$HERE/stack.env.example" "$STACK_ENV"
  echo "EDIT $STACK_ENV (public URL, webhook URL, TURN) then re-run this script." >&2
  [ "$DRY" = 1 ] || exit 3
fi

echo "==> Kernel network buffers"
run install -m 0644 "$HERE/sysctl-dar-livekit.conf" /etc/sysctl.d/99-dar-livekit.conf
run sysctl --system >/dev/null

echo "==> Stack files"
run install -m 0644 "$HERE/docker-compose.yml" "$STACK_DIR/docker-compose.yml"
run ln -sf "$STACK_ENV" "$STACK_DIR/.env"
run bash "$HERE/render-config.sh" --stack-env "$STACK_ENV" --keys-env "$KEYS_ENV" --out "$CONF_DIR"

if [ "$REPLACE_M0" = 1 ]; then
  echo "==> Stopping the M0 spike (kept installed for rollback)"
  run systemctl disable --now dar-livekit 2>/dev/null || true
fi

echo "==> Pull and start"
run docker compose --project-directory "$STACK_DIR" -f "$STACK_DIR/docker-compose.yml" pull
run docker compose --project-directory "$STACK_DIR" -f "$STACK_DIR/docker-compose.yml" up -d
[ "$DRY" = 1 ] || bash "$HERE/healthcheck.sh" || { echo "HEALTHCHECK FAILED - run rollback-livekit-stack.sh if this is not quickly fixable." >&2; exit 1; }

echo "==> Firewall (media ports)"
RTC_TCP=$(grep -E '^RTC_TCP_PORT=' "$STACK_ENV" | cut -d= -f2 || true); RTC_UDP=$(grep -E '^RTC_UDP_PORT=' "$STACK_ENV" | cut -d= -f2 || true)
if [ "$OPEN_PORTS" = 1 ]; then
  run ufw allow "${RTC_TCP:-7881}/tcp"; run ufw allow "${RTC_UDP:-7882}/udp"
else
  echo "    ports stay closed. Owner opens them: sudo ufw allow ${RTC_TCP:-7881}/tcp && sudo ufw allow ${RTC_UDP:-7882}/udp"
  echo "    (TURN, if enabled: 5349/tcp and 3478/udp)"
fi

cat <<'NEXT'

LIVEKIT_STACK_OK. Next (owner), in this order:
  1. Dar.Api environment (/etc/dar/*.env): LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET (same values as livekit.env),
     Recording__Enabled=true, Recording__EgressRoot=/out, Recording__FinalRoot=/var/lib/dar-recordings/final
     then: sudo systemctl restart dar-api
  2. Install the post-meeting worker: sudo bash deploy/livekit/worker/install-recording-worker.sh --enable-recording-worker
  3. Run the acceptance test before any real class: deploy/livekit/loadtest/README.md
NEXT
