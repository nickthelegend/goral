#!/bin/sh
# One chain-lock session for the film: fork + fresh deploy, the server, the capture, then everything stopped.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$ROOT/scripts/fork-up.sh" || exit 1
cd "$ROOT/packages/server"
GORAL_NETWORK=fork GORAL_RPC=http://127.0.0.1:8783 BASE_BUILDER_CODE=bc_goral_fork PORT=8780 nohup npx tsx src/main.ts > "$ROOT/test-results/film-server.log" 2>&1 &
SP=$!
for i in $(seq 1 40); do curl -s localhost:8780/api/health >/dev/null && break; sleep 1; done
GORAL_URL=http://127.0.0.1:8780 node "$ROOT/scripts/film-capture.mjs"; RC=$?
pkill -P $SP 2>/dev/null; kill $SP 2>/dev/null
"$ROOT/scripts/fork-down.sh"
exit $RC
