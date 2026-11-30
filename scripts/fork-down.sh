#!/bin/sh
# Release only the locks bearing this fork's PID.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCK="${GORAL_CHAIN_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/chain}"
HEAVY="${GORAL_HEAVY_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/heavy}"
P="$ROOT/packages/server/data/fork.pid"
[ -s "$P" ] || exit 0
pid=$(cat "$P")
case "$pid" in ''|*[!0-9]*) exit 1;; esac
[ "$(cat "$LOCK/owner" 2>/dev/null)" = "goral pid=$pid" ] || exit 1
if kill -0 "$pid" 2>/dev/null; then
  case "$(ps -p "$pid" -o comm=)" in */base-anvil|*/anvil) kill "$pid";; *) exit 1;; esac
  while kill -0 "$pid" 2>/dev/null; do sleep 1; done
fi
[ "$(cat "$HEAVY/pid" 2>/dev/null)" != "$pid" ] || rm -rf "$HEAVY"
[ "$(cat "$LOCK/owner" 2>/dev/null)" != "goral pid=$pid" ] || rm -rf "$LOCK"
rm -f "$P"
