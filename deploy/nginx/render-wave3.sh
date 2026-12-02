#!/usr/bin/env bash
# Renders the Wave 3 nginx snippet (enrollment writes). It reuses the Wave 2 map and proxy snippet: render those first.
# usage: render-wave3.sh <out-dir> [snippet-dir-for-includes]
#   staging:    render-wave3.sh /etc/nginx/snippets
#   production: NOT done: needs the owner's go (production renames dar-wave* to dar-prod-wave*, see w-prod-nginx.sh).
# Then: include dar-wave3-routes.conf inside the server block after dar-wave2-routes.conf.
set -euo pipefail
OUT="${1:?out dir}"; SNIP="${2:-$OUT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sed -e "s#__SNIPPET_DIR__#$SNIP#g" "$HERE/wave3-routes.tpl.conf" >"$OUT/dar-wave3-routes.conf"
echo "rendered 1 file into $OUT"
