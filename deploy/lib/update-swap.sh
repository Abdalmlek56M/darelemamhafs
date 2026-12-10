# shellcheck shell=bash
# =============================================================================
# Dar production update - stop/start services and swap the staged binaries
# =============================================================================
# Sourced by deploy/lib/update-functions.sh (through deploy/update.sh only).
# Defines : stop_services, start_services, swap_binaries (previous copies are
#           kept as legacy.old.<stamp>/api.old.<stamp> and restored on failure)
#           and swap_meet_bot (same pattern for the optional meet recorder bot).
# =============================================================================
# shellcheck disable=SC2034,SC2154

stop_services() {
  SERVICES_STOPPED=1
  if [ "$MEET_BOT_ENABLED" -eq 1 ]; then
    $SUDO systemctl stop "$MEET_BOT_SERVICE" || true
  fi
  # shellcheck disable=SC2086
  $SUDO systemctl stop $SVC_UNITS || true
}

start_services() {
  # shellcheck disable=SC2086
  $SUDO systemctl start $SVC_UNITS || true
  if [ "$MEET_BOT_ENABLED" -eq 1 ]; then
    $SUDO systemctl start "$MEET_BOT_SERVICE" || true
  fi
  local unit all_active=1
  for unit in $SVC_UNITS; do
    $SUDO systemctl is-active --quiet "$unit" || all_active=0
  done
  [ "$all_active" -eq 1 ] && SERVICES_STOPPED=0
}

swap_binaries() {
  step "Swap binaries"
  $SUDO install -d -m 0755 -o dar -g dar "$APP_ROOT"
  if [ "$SINGLE_HOST" -eq 0 ] && [ -d "$APP_ROOT/legacy" ]; then
    OLD_LEGACY="$APP_ROOT/legacy.old.$STAMP"
    $SUDO mv "$APP_ROOT/legacy" "$OLD_LEGACY"
    info "previous legacy kept at $OLD_LEGACY"
  fi
  if [ -d "$APP_ROOT/api" ]; then
    OLD_API="$APP_ROOT/api.old.$STAMP"
    $SUDO mv "$APP_ROOT/api" "$OLD_API"
    info "previous api kept at $OLD_API"
  fi
  if [ "$SINGLE_HOST" -eq 0 ] && ! $SUDO mv "$APP_ROOT/legacy.new" "$APP_ROOT/legacy"; then
    if [ -n "$OLD_LEGACY" ] && [ -d "$OLD_LEGACY" ]; then
      $SUDO mv "$OLD_LEGACY" "$APP_ROOT/legacy" || true
    fi
    fail "could not move the new legacy binaries into place"
  fi
  if ! $SUDO mv "$APP_ROOT/api.new" "$APP_ROOT/api"; then
    if [ "$SINGLE_HOST" -eq 0 ]; then
      $SUDO mv "$APP_ROOT/legacy" "$APP_ROOT/legacy.failed.$STAMP" || true
    fi
    if [ -n "$OLD_LEGACY" ] && [ -d "$OLD_LEGACY" ]; then
      $SUDO mv "$OLD_LEGACY" "$APP_ROOT/legacy" || true
    fi
    if [ -n "$OLD_API" ] && [ -d "$OLD_API" ]; then
      $SUDO mv "$OLD_API" "$APP_ROOT/api" || true
    fi
    fail "could not move the new api binaries into place"
  fi
  if [ "$SINGLE_HOST" -eq 1 ]; then
    $SUDO chown -R dar:dar "$APP_ROOT/api"
    publish_spa
  else
    $SUDO chown -R dar:dar "$APP_ROOT/legacy" "$APP_ROOT/api"
  fi
  swap_meet_bot
  SWAPPED=1
}

# Single-host: nginx serves the SPA from $WEB_ROOT/current (same layout as the cutover kit). A new stamp directory is
# copied first and only then is the symlink flipped, so a failed copy never changes what visitors get.
publish_spa() {
  local dist="$REPO_DIR/frontend/dist"
  [ -f "$dist/index.html" ] || fail "frontend build output is missing index.html"
  $SUDO install -d -m 0755 "$WEB_ROOT"
  $SUDO cp -a "$dist" "$WEB_ROOT/$STAMP"
  OLD_WEB="$(readlink "$WEB_ROOT/current" 2>/dev/null || true)"
  $SUDO ln -sfn "$WEB_ROOT/$STAMP" "$WEB_ROOT/current"
  WEB_SWAPPED=1
  info "SPA published at $WEB_ROOT/$STAMP (previous: ${OLD_WEB:-none})"
}

swap_meet_bot() {
  [ "$MEET_BOT_ENABLED" -eq 1 ] || return 0
  step "Swap meet recorder bot"
  if [ -d "$MEET_BOT_DIR" ]; then
    OLD_MEET_BOT="$MEET_BOT_DIR.old.$STAMP"
    $SUDO mv "$MEET_BOT_DIR" "$OLD_MEET_BOT"
    info "previous bot kept at $OLD_MEET_BOT"
  fi
  if ! $SUDO mv "$MEET_BOT_NEW" "$MEET_BOT_DIR"; then
    if [ -n "$OLD_MEET_BOT" ] && [ -d "$OLD_MEET_BOT" ]; then
      $SUDO mv "$OLD_MEET_BOT" "$MEET_BOT_DIR" || true
    fi
    fail "could not move the new meet-bot build into place"
  fi
  $SUDO chown -R dar:dar "$MEET_BOT_DIR"
  $SUDO chmod 0755 "$MEET_BOT_DIR"
  MEET_BOT_SWAPPED=1
}
