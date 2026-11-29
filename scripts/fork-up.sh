#!/bin/sh
# Takes the machine-wide chain lock, starts a base-anvil fork of Base mainnet on :8783 (PID in data/fork.pid), and
# deploys Goral on it. Stop with scripts/fork-down.sh, which kills the fork and releases the lock.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCK="${GORAL_CHAIN_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/chain}"
mkdir -p "$ROOT/packages/server/data"
if [ -n "${GORAL_CHAIN_LOCK_SKIP:-}" ]; then :; else
  until mkdir "$LOCK" 2>/dev/null; do
    # stale rule: older than 15 minutes and no fork running anywhere
    if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +15 2>/dev/null)" ] && ! pgrep -f 'anvil|surfpool|solana-test-validator' >/dev/null; then rm -rf "$LOCK"; continue; fi
    sleep 20
  done
  echo "goral fork+deploy+e2e $(date -u +%FT%TZ)" > "$LOCK/owner"
fi
nohup "$HOME/.foundry/bin/base-anvil" --silent --host 127.0.0.1 --port 8783 --fork-url "${BASE_RPC_URL:-https://mainnet.base.org}" --retries 20 --fork-retry-backoff 1500 > "$ROOT/packages/server/data/fork.log" 2>&1 &
echo $! > "$ROOT/packages/server/data/fork.pid"
# lock rule v2: the owner file carries the fork's PID, so others can tell a live lock from a stale one (kill -0)
[ -n "${GORAL_CHAIN_LOCK_SKIP:-}" ] || echo "goral fork+deploy+e2e $(date -u +%FT%TZ) pid=$(cat "$ROOT/packages/server/data/fork.pid")" > "$LOCK/owner"
for i in $(seq 1 60); do cast block-number --rpc-url http://127.0.0.1:8783 >/dev/null 2>&1 && break; sleep 1; done
cast block-number --rpc-url http://127.0.0.1:8783 >/dev/null || { echo "fork did not start: $(head -3 "$ROOT/packages/server/data/fork.log")"; exit 1; }
echo "fork up at block $(cast block-number --rpc-url http://127.0.0.1:8783), pid $(cat "$ROOT/packages/server/data/fork.pid")"
[ "${1:-}" = "--no-deploy" ] && exit 0
cd "$ROOT/packages/server" && GORAL_RPC=http://127.0.0.1:8783 npx tsx scripts/deploy.ts --fresh
