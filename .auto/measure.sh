#!/usr/bin/env bash
set -euo pipefail
node --check .auto/rails.mjs
pnpm run build
# Pass only the command search path into the synthetic review environment.
env -i PATH="$PATH" TZ=UTC LC_ALL=C GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null node .auto/rails.mjs
