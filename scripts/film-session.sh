#!/bin/sh
# One chain-lock session for the film: fork + fresh deploy, the server, (FILM_E2E=1: the e2e first, so the live feed has
# real pulls), the capture, then everything stopped.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$ROOT/scripts/fork-up.sh" || exit 1
cd "$ROOT/packages/server"
GORAL_NETWORK=fork GORAL_RPC=http://127.0.0.1:8783 BASE_BUILDER_CODE=bc_goral_fork PORT=8780 nohup npx tsx src/main.ts > "$ROOT/test-results/film-server.log" 2>&1 &
SP=$!
for i in $(seq 1 40); do curl -s localhost:8780/api/health >/dev/null && break; sleep 1; done
E2E=0
if [ -n "${FILM_E2E:-}" ]; then (GORAL_URL=http://127.0.0.1:8780 GORAL_RPC=http://127.0.0.1:8783 npx tsx scripts/e2e.ts) > "$ROOT/test-results/film-e2e.log" 2>&1; E2E=$?; fi
if [ -n "${FILM_TOUR:-}" ]; then GORAL_URL=http://127.0.0.1:8780 node "$ROOT/scripts/ui-tour.mjs" > "$ROOT/test-results/film-tour.log" 2>&1 || E2E=1; fi
GORAL_URL=http://127.0.0.1:8780 node "$ROOT/scripts/film-capture.mjs"; RC=$?
[ $E2E -ne 0 ] && RC=$E2E
pkill -P $SP 2>/dev/null; kill $SP 2>/dev/null
"$ROOT/scripts/fork-down.sh"
exit $RC
