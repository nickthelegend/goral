#!/bin/sh
# Kills the fork started by fork-up.sh (by PID) and releases the chain lock if this repo holds it.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCK="${GORAL_CHAIN_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/chain}"
P="$ROOT/packages/server/data/fork.pid"
[ -f "$P" ] && kill "$(cat "$P")" 2>/dev/null && echo "fork $(cat "$P") stopped"; rm -f "$P"
grep -q '^goral' "$LOCK/owner" 2>/dev/null && rm -rf "$LOCK" && echo "chain lock released"
exit 0
