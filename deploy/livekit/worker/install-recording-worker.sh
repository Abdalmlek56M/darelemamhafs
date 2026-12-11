#!/usr/bin/env bash
# Installs the post-meeting worker (needs python3, ffmpeg and optionally rclone). Owner-run.
#   sudo bash deploy/livekit/worker/install-recording-worker.sh --enable-recording-worker [--dry-run]
# Rollback: sudo systemctl disable --now dar-recording-worker.timer; sudo rm -rf /opt/dar-recording-worker \
#           /etc/systemd/system/dar-recording-worker.* ; sudo systemctl daemon-reload   (recordings are kept)
set -euo pipefail
HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENABLED=0; DRY=0
for a in "$@"; do case "$a" in --enable-recording-worker) ENABLED=1 ;; --dry-run) DRY=1 ;; *) echo "Unknown argument: $a" >&2; exit 2 ;; esac; done
[ "$ENABLED" = 1 ] || { echo "REFUSED: pass --enable-recording-worker." >&2; exit 2; }
run() { if [ "$DRY" = 1 ]; then echo "DRYRUN: $*"; else "$@"; fi; }
[ "$DRY" = 1 ] || [ "$(id -u)" -eq 0 ] || { echo "Run as root." >&2; exit 1; }
for tool in python3 ffmpeg ffprobe; do command -v "$tool" >/dev/null 2>&1 || { echo "$tool is required (apt install ffmpeg python3)." >&2; [ "$DRY" = 1 ] || exit 1; }; done
command -v rclone >/dev/null 2>&1 || echo "NOTE: rclone is not installed; offload stays off until you install and configure it."

id dar-rec >/dev/null 2>&1 || run useradd --system --home-dir /var/lib/dar-recordings --shell /usr/sbin/nologin dar-rec
run install -d -m 0750 -o dar-rec -g dar-rec /var/lib/dar-recordings/final
run install -d -m 0755 /opt/dar-recording-worker
run install -m 0644 "$HERE/merge_plan.py" /opt/dar-recording-worker/merge_plan.py
run install -m 0755 "$HERE/dar-recording-worker.py" /opt/dar-recording-worker/dar-recording-worker.py
[ -f /etc/dar/recording-worker.env ] || run install -m 0640 -o root -g dar-rec "$HERE/worker.env.example" /etc/dar/recording-worker.env
run install -m 0644 "$HERE/dar-recording-worker.service" /etc/systemd/system/dar-recording-worker.service
run install -m 0644 "$HERE/dar-recording-worker.timer" /etc/systemd/system/dar-recording-worker.timer
run systemctl daemon-reload
echo "Raw files are written by the Egress container as root: allow the worker to read and delete them:"
echo "  sudo chgrp -R dar-rec /var/lib/dar-recordings/raw && sudo chmod -R g+rwX /var/lib/dar-recordings/raw"
echo "Set DAR_SERVICE_TOKEN in /etc/dar/recording-worker.env, then: sudo systemctl enable --now dar-recording-worker.timer"
echo "Dar.Api must be able to read the final files: add the dar user to group dar-rec (sudo usermod -aG dar-rec dar) and restart dar-api."
