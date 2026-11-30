#!/bin/sh
# All Foundry tests use Base mainnet state and serialize with the live fork/browser tour.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
. "$ROOT/scripts/fork-locks.sh"
take_fork_locks
cd "$ROOT/packages/contracts"
"$HOME/.foundry/bin/base-forge" test -j 1 "$@"
