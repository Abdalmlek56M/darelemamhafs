#!/usr/bin/env bash
# Media storage settings for /etc/dar/legacy.env (sourced by setup-host-services.sh).
# Reads only the Media__* lines of the current file; never copies, moves or deletes media.

# media_env_lines <legacy-env> <default-dir> <confirmed 0|1>
# Prints the Media__* lines the new env file must contain. Fails when an existing
# install has no media root and the operator has not confirmed the copy.
media_env_lines() {
  local env_file="$1" default_dir="$2" confirmed="$3" current=""
  if $SUDO test -f "$env_file"; then
    current="$($SUDO sed -n '/^Media__/p' "$env_file")" || return 1
    if ! grep -q '^Media__RootPath=.' <<<"$current" && [ "$confirmed" != "1" ]; then
      {
        echo "STOP: $env_file exists but has no Media__RootPath. Nothing was changed."
        echo "Uploaded files may still be in a temporary directory that a restart wipes."
        echo "Copy them to $default_dir, verify checksums, then re-run with --confirm-media-copied."
      } >&2
      return 1
    fi
  fi
  if grep -q '^Media__RootPath=.' <<<"$current"; then
    printf '%s\n' "$current"
    return 0
  fi
  # New install, or an existing one whose files the operator has copied.
  grep -v -e '^Media__RootPath=' -e '^Media__RequirePersistentRoot=' -e '^$' <<<"$current" || true
  printf 'Media__RootPath=%s\nMedia__RequirePersistentRoot=true\n' "$default_dir"
}
