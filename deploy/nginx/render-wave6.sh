#!/usr/bin/env bash
# Renders the Wave 6 nginx snippet (users, trash and audit restore, settings, media and receipts). It reuses the Wave 2 map and proxy
# snippet, but needs the version of THIS repository (the map gained the classes D and UD): render wave2 again before including it.
# usage: render-wave6.sh <out-dir> [snippet-dir-for-includes]
#   staging:    render-wave6.sh /etc/nginx/snippets   (through z6-stg-nginx6.sh, which also re-renders the wave2 map and proxy)
#   production: NOT done: needs the owner's go (production renames dar-wave* to dar-prod-wave*, see w-prod-nginx.sh), a new map and
#               Media__RootPath on BOTH hosts pointing at the same directory.
# Then: include dar-wave6-routes.conf inside the server block after dar-wave5-routes.conf.
set -euo pipefail
OUT="${1:?out dir}"; SNIP="${2:-$OUT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sed -e "s#__SNIPPET_DIR__#$SNIP#g" "$HERE/wave6-routes.tpl.conf" >"$OUT/dar-wave6-routes.conf"
echo "rendered 1 file into $OUT"
