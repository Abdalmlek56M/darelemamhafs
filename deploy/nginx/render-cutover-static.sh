#!/usr/bin/env bash
# Renders the cutover static-hosting snippets (NOT used by any live host until the owner approves the cutover).
# usage: render-cutover-static.sh <out-dir> <web-root> [snippet-dir-for-includes]
# writes dar-spa-routes.conf, dar-spa-headers.conf and dar-spa-headers-room.conf (the room page may use camera, microphone and screen sharing).
set -euo pipefail
OUT="${1:?out dir}"; WEB="${2:?web root}"; SNIP="${3:-$OUT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sed -e "s#__WEB_ROOT__#$WEB#g" -e "s#__SNIPPET_DIR__#$SNIP#g" "$HERE/cutover-static.tpl.conf" >"$OUT/dar-spa-routes.conf"
sed -e 's#__PERMISSIONS_POLICY__#camera=(), microphone=(self), geolocation=(), payment=(), usb=()#' "$HERE/cutover-spa-headers.tpl.conf" >"$OUT/dar-spa-headers.conf"
sed -e 's#__PERMISSIONS_POLICY__#camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()#' "$HERE/cutover-spa-headers.tpl.conf" >"$OUT/dar-spa-headers-room.conf"
echo "rendered 3 files into $OUT"
