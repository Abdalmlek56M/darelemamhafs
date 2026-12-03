#!/usr/bin/env bash
# Renders the Wave 5 nginx snippet (money writes). It reuses the Wave 2 map and proxy snippet (render those first) and needs the
# Wave 1 routes of THIS version (they no longer hold /api/collection-reports): re-render wave1 too.
# usage: render-wave5.sh <out-dir> [snippet-dir-for-includes]
#   staging:    render-wave5.sh /etc/nginx/snippets   (through wave5-switch.sh, which also re-renders wave1)
#   production: NOT done: needs the owner's go (production renames dar-wave* to dar-prod-wave*, see w-prod-nginx.sh).
# Then: include dar-wave5-routes.conf inside the server block after dar-wave4-routes.conf.
set -euo pipefail
OUT="${1:?out dir}"; SNIP="${2:-$OUT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sed -e "s#__SNIPPET_DIR__#$SNIP#g" "$HERE/wave5-routes.tpl.conf" >"$OUT/dar-wave5-routes.conf"
echo "rendered 1 file into $OUT"
