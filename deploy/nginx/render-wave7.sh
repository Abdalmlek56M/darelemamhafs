#!/usr/bin/env bash
# Renders the Wave 7 nginx snippet (sign-in and session). It reuses the Wave 2 map and proxy snippet.
# usage: render-wave7.sh <out-dir> [snippet-dir-for-includes]
#   staging:    render-wave7.sh /etc/nginx/snippets   (through za7-stg-nginx7.sh)
#   production: NOT done by this script: needs the owner's go in chat, a quiet time, and the cutover plan in
#               LEGACY-RETIREMENT-PLAN.md section "Final cutover (prepared)". Production names its snippets dar-prod-wave*.
# Then: include dar-wave7-routes.conf inside the server block after dar-wave6-routes.conf.
set -euo pipefail
OUT="${1:?out dir}"; SNIP="${2:-$OUT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sed -e "s#__SNIPPET_DIR__#$SNIP#g" "$HERE/wave7-routes.tpl.conf" >"$OUT/dar-wave7-routes.conf"
echo "rendered 1 file into $OUT"
