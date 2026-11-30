#!/bin/sh
# Start a local Base fork while holding both machine-wide locks for its lifetime.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCK="${GORAL_CHAIN_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/chain}"
HEAVY="${GORAL_HEAVY_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/heavy}"
DATA="$ROOT/packages/server/data"
mkdir -p "$DATA"
take() {
  dir=$1; marker=$2; value=$3
  until mkdir "$dir" 2>/dev/null; do
    owner=$(sed -nE 's/^([0-9]+)$/\1/p;s/^.*pid=([0-9]+)( .*)?$/\1/p' "$dir/$marker" 2>/dev/null || :)
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
      rm -rf "$dir"
      continue
    fi
    sleep 30
  done
  echo "$value" > "$dir/$marker"
}
take "$LOCK" owner "goral pid=$$"
trap '[ "$(cat "$LOCK/owner" 2>/dev/null)" != "goral pid=$$" ] || rm -rf "$LOCK"' EXIT
take "$HEAVY" pid "$$"
trap '[ "$(cat "$HEAVY/pid" 2>/dev/null)" != "$$" ] || rm -rf "$HEAVY"; [ "$(cat "$LOCK/owner" 2>/dev/null)" != "goral pid=$$" ] || rm -rf "$LOCK"' EXIT
if lsof -nP -iTCP:8783 -sTCP:LISTEN >/dev/null; then echo "Port 8783 is already in use"; exit 1; fi
nohup "$HOME/.foundry/bin/base-anvil" --silent --host 127.0.0.1 --port 8783 --fork-url "${BASE_RPC_URL:-https://mainnet.base.org}" --retries 20 --fork-retry-backoff 1500 > "$DATA/fork.log" 2>&1 &
fork_pid=$!
echo "$fork_pid" > "$DATA/fork.pid"
echo "goral pid=$fork_pid" > "$LOCK/owner"
echo "$fork_pid" > "$HEAVY/pid"
trap '"$ROOT/scripts/fork-down.sh"' EXIT
for i in $(seq 1 60); do
  kill -0 "$fork_pid" 2>/dev/null || { echo "Local fork stopped during startup"; exit 1; }
  cast block-number --rpc-url http://127.0.0.1:8783 >/dev/null 2>&1 && break
  sleep 1
done
cast block-number --rpc-url http://127.0.0.1:8783 >/dev/null || exit 1
echo "Fork ready, pid $fork_pid"
if [ "${1:-}" != "--no-deploy" ]; then
  cd "$ROOT/packages/server"
  GORAL_NETWORK=fork GORAL_RPC=http://127.0.0.1:8783 node --import tsx scripts/deploy.ts --fresh
fi
trap - EXIT
