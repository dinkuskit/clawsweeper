#!/usr/bin/env bash
set -euo pipefail
log=$(mktemp "${RAILS_PROOF_DIR:-${TMPDIR:-/tmp}}/suite.XXXXXXXX")
echo "Suite: $log"
if ! pnpm test >"$log" 2>&1; then
  tail -60 "$log"
  exit 1
fi
tail -9 "$log"
