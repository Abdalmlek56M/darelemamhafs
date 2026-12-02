#!/usr/bin/env bash
# Renders the Wave 1 nginx snippets for one environment into an output directory.
# usage: render-wave1.sh <out-dir> <legacy-port> <new-port> <http|https> [snippet-dir-for-includes]
#   staging:    render-wave1.sh /etc/nginx/snippets 6180 6181 http
#   production: render-wave1.sh /etc/nginx/snippets 5080 5081 https   (NOT done yet: needs the owner's go)
# Then: include dar-wave1-map.conf at http level (conf.d) and dar-wave1-routes.conf inside the server block.
set -euo pipefail
OUT="${1:?out dir}"; LEGACY="${2:?legacy port}"; NEW="${3:?new port}"; PROTO="${4:?http|https}"; SNIP="${5:-$OUT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
render() { sed -e "s/__LEGACY_PORT__/$LEGACY/g" -e "s/__NEW_PORT__/$NEW/g" -e "s/__FORWARDED_PROTO__/$PROTO/g" -e "s#__SNIPPET_DIR__#$SNIP#g" "$HERE/$1" >"$OUT/$2"; }
render wave1-map.tpl.conf dar-wave1-map.conf
render wave1-routes.tpl.conf dar-wave1-routes.conf
render wave1-proxy.tpl.conf dar-wave1-proxy.conf
echo "rendered 3 files into $OUT"
