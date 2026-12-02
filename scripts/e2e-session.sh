#!/bin/sh
# The whole end-to-end run on a fresh fork, under the machine-wide chain lock: a base-anvil fork of Base mainnet, a fresh
# deploy, the server (with its VRF keeper), scripts/e2e.ts, then the UI tour if asked (E2E_TOUR=1) and the OG image from the live landing (E2E_OG=1), then everything
# stopped and the lock released. The e2e moves the fork's clock 60 days, so every run needs its own fork.
#   sh scripts/e2e-session.sh            → docs/proof/fork-e2e.json
# Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/test-results"
"$ROOT/scripts/fork-up.sh" > "$ROOT/test-results/fork-up.log" 2>&1 || { tail -5 "$ROOT/test-results/fork-up.log"; exit 1; }
if [ "${E2E_NO_AGENT:-}" = 1 ]; then
  export ANTHROPIC_API_KEY='' GORAL_ANTHROPIC_ENV=/dev/null
  export GORAL_SHOTS_DIR="${GORAL_SHOTS_DIR:-test-results/no-agent/shots}"
fi
SP=""
cleanup() {
  if [ -n "$SP" ]; then kill "$SP" 2>/dev/null || :; wait "$SP" 2>/dev/null || :; fi
  "$ROOT/scripts/fork-down.sh"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
if lsof -nP -iTCP:8780 -sTCP:LISTEN >/dev/null; then echo "Port 8780 is already in use"; exit 1; fi
cd "$ROOT"
if [ -n "${E2E_TOUR:-}${E2E_OG:-}" ]; then pnpm --filter @goral/web build || exit 1; fi
cd "$ROOT/packages/server"
GORAL_NETWORK=fork GORAL_RPC=http://127.0.0.1:8783 BASE_BUILDER_CODE=bc_goral_fork PORT=8780 nohup node --import tsx src/main.ts > "$ROOT/test-results/e2e-server.log" 2>&1 &
SP=$!
for i in $(seq 1 60); do curl -s localhost:8780/api/health >/dev/null && break; sleep 1; done
RC=0
if [ -n "${E2E_TOUR:-}" ]; then GORAL_URL=http://127.0.0.1:8780 node "$ROOT/scripts/ui-tour.mjs" > "$ROOT/test-results/ui-tour.log" 2>&1 || RC=2; fi
# the OG image is a screenshot of the live landing, so it is taken while the fork has real pulls
if [ -n "${E2E_OG:-}" ]; then GORAL_URL=http://127.0.0.1:8780 node "$ROOT/scripts/og-from-landing.mjs" >> "$ROOT/test-results/ui-tour.log" 2>&1 && cwebp -quiet -q 84 "$ROOT/assets/brand/og.jpg" -o "$ROOT/assets/brand/og.webp"; fi
GORAL_URL=http://127.0.0.1:8780 GORAL_RPC=http://127.0.0.1:8783 npx tsx scripts/e2e.ts > "$ROOT/test-results/e2e.log" 2>&1 || RC=1

grep -E "^[✓✗]|passed" "$ROOT/test-results/e2e.log"
exit $RC
