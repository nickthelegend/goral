#!/bin/sh
# Rehearses the mainnet go-live on a base-anvil fork of Base mainnet, with no money: the exact
# `GORAL_NETWORK=mainnet … scripts/deploy.ts --yes` path (a Chainlink VRF v2.5 subscription, the Starter series, KyberSwap
# buys into the vault), signed by a throwaway key that the fork funds. Then one rip from a fork user that sends a real
# VRF request on Chainlink's 2 gwei lane (its nodes don't answer forks, so it stays "waiting"), a day's time warp and the refund.
# Writes docs/proof/mainnet-dryrun.json. Takes and releases the machine-wide chain lock.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
R="$ROOT/packages/server/data/rehearsal"; mkdir -p "$R"
GORAL_CHAIN_LOCK_SKIP="${GORAL_CHAIN_LOCK_SKIP:-}" "$ROOT/scripts/fork-up.sh" --no-deploy
cd "$ROOT/packages/server"
export GORAL_RPC=http://127.0.0.1:8783 GORAL_NETWORK=mainnet GORAL_DEPLOYER_KEY_FILE="$R/deployer.key" GORAL_DEPLOYMENT="$R/mainnet.json" GORAL_REHEARSAL=1 GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH BASE_BUILDER_CODE="${BASE_BUILDER_CODE:-bc_goral_rehearsal}"
npx tsx scripts/rehearse.ts || { "$ROOT/scripts/fork-down.sh"; exit 1; }
"$ROOT/scripts/fork-down.sh"
