#!/usr/bin/env bash
# Rolls the media stack back. Recordings already on disk are NEVER touched.
#   sudo bash rollback-livekit-stack.sh --yes [--restore-m0] [--remove-stack-files]
#   --restore-m0          start the M0 spike service again (dar-livekit.service) after stopping the stack
#   --remove-stack-files  also delete /opt/dar-livekit, /etc/dar/livekit (rendered configs) and the sysctl file
# Closing the media ports is an owner action; the commands are printed at the end.
set -euo pipefail
YES=0; RESTORE=0; REMOVE=0
for a in "$@"; do case "$a" in --yes) YES=1 ;; --restore-m0) RESTORE=1 ;; --remove-stack-files) REMOVE=1 ;; *) echo "Unknown argument: $a" >&2; exit 2 ;; esac; done
[ "$YES" = 1 ] || { echo "Add --yes to confirm. This stops live meetings' media." >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { echo "Run as root." >&2; exit 1; }

if [ -f /opt/dar-livekit/docker-compose.yml ]; then
  docker compose --project-directory /opt/dar-livekit -f /opt/dar-livekit/docker-compose.yml down
fi
if [ "$REMOVE" = 1 ]; then
  rm -rf /opt/dar-livekit /etc/dar/livekit /etc/sysctl.d/99-dar-livekit.conf
fi
if [ "$RESTORE" = 1 ] && [ -f /etc/systemd/system/dar-livekit.service ]; then
  systemctl enable --now dar-livekit
  systemctl is-active dar-livekit
fi
cat <<'DONE'
ROLLBACK_OK. Recording files under /var/lib/dar-recordings were kept.
Also (owner): set Recording__Enabled=false in the Dar.Api env and restart dar-api, so no mode can start a recording.
Close the media ports if they are no longer needed:
  sudo ufw delete allow 7881/tcp; sudo ufw delete allow 7882/udp   # and 5349/tcp, 3478/udp if TURN was on
DONE
