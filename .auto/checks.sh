#!/usr/bin/env bash
set -euo pipefail
export TMPDIR="$(cd "${TMPDIR:-/tmp}" && pwd -P)"
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
log=$(mktemp "${RAILS_PROOF_DIR:-${TMPDIR:-/tmp}}/suite.XXXXXXXX")
echo "Suite: $log"
if ! pnpm test >"$log" 2>&1; then
  tail -60 "$log"
  exit 1
fi
tail -9 "$log"
