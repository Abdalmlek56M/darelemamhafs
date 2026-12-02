#!/usr/bin/env bash
# Renders the Wave 4 nginx snippet (payroll lock, attendance, admin requests). It reuses the Wave 2 map and proxy snippet:
# render those first (the map needs the G class of this version).
# usage: render-wave4.sh <out-dir> [snippet-dir-for-includes]
#   staging:    render-wave4.sh /etc/nginx/snippets
#   production: NOT done: needs the owner's go (production renames dar-wave* to dar-prod-wave*, see w-prod-nginx.sh).
# Then: include dar-wave4-routes.conf inside the server block after dar-wave3-routes.conf.
set -euo pipefail
OUT="${1:?out dir}"; SNIP="${2:-$OUT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sed -e "s#__SNIPPET_DIR__#$SNIP#g" "$HERE/wave4-routes.tpl.conf" >"$OUT/dar-wave4-routes.conf"
echo "rendered 1 file into $OUT"
