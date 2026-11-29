# Goral: mainnet runbook (v2, Chainlink VRF)

**Nothing has been sent on Base mainnet.** Nick funds one address and runs one command. Everything below already ran on
a base-anvil fork of Base mainnet: `scripts/mainnet-dryrun.sh` runs the exact `--yes` path with a throwaway deployer,
and its proof is in [proof/mainnet-dryrun.json](proof/mainnet-dryrun.json).

## The go-live
From `packages/server`, first a **dry run** (reads only):
```bash
GORAL_NETWORK=mainnet npx tsx scripts/deploy.ts
```
It prints the deployer (`data/mainnet/deployer.key`: created on first run, 0600, never printed, separate from every fork
key), its balances and what it needs. On Nov 29 the mainnet deployer was **`0x06Fe2e805B69C7Bcc1596D52f67d87B7BFaE266E`**.

Then the deploy:
```bash
GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH BASE_BUILDER_CODE=<code from base.dev> npx tsx scripts/deploy.ts --yes
```
It **refuses** without the opt-in, and while the deployer is short of ETH or USDC. Otherwise it:
1. **VRF:** creates a Chainlink VRF v2.5 subscription owned by the deployer on `0xd5D5…F634`, and funds it with
   `GORAL_VRF_FUND_ETH` of native ETH (default 0.002).
2. **Contracts:**
   - deploys Goral (coordinator immutable, Chainlink's **2 gwei lane** `0x00b8…ccab`), GoralRenderer, GoralCircles and
     GoralSocial;
   - adds Goral and GoralCircles as consumers;
   - allows KyberSwap's router for instant sells.
3. **Seed:** lists the four stocks, creates the **Starter** series (Tesla and SpaceX; 3 cards for $1; 0.6× to a 25×
   Grail; EV 92.07%) and adds the Musk-verse set.
4. **Vault:** buys `GORAL_SEED_USD` (default $30) of TSLAc and of SPCXc on KyberSwap's best route, then restocks.
5. **Records:** writes `deployments/mainnet.json` and `docs/proof/mainnet.json` (Basescan links), fills the README row,
   and prints the verify command.

At the end of the event:
```bash
GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH npx tsx scripts/deploy.ts --sweep-only --return <your address>
```
This sends revenue USDC and the vault's **free** stock back. Cards keep their stock; the contract can't release it.
The VRF subscription's leftover ETH can be withdrawn by its owner on Chainlink's VRF app.

## What the rehearsal proved (fork of Base mainnet, Nov 29 2026)
- **Deploy:** the exact `--yes` path deployed all four contracts, created and funded a real subscription
  (0.002 ETH), and made Goral and GoralCircles consumers.
- **A real VRF request:** a user rip sent `RandomWordsRequested` on **Chainlink's 2 gwei lane** (`isChainlink2gweiLane:
  true`). Chainlink's nodes don't answer a fork, so the pack waited. After a 24 h time warp `refundStuck` returned
  exactly $1.
- **Sells:** KyberSwap's router is allowed for instant sells.

## Budget
Gas is measured on the fork (rehearsal gas report) and priced at Base's ~0.006 gwei; ETH ≈ $1,625.

| Line | Gas | Cost | Refundable? |
|---|---|---|---|
| VRF subscription: create + fund | 165,943 | ≈ $0.002 | no |
| Deploy Goral (24.4 KB), Renderer, Circles, Social | 9,669,403 | ≈ $0.09 + L1 data | no |
| Wire up: setRenderer, 2× addConsumer, setSellRouter | 269,137 | ≈ $0.003 | no |
| addStock × 4, Starter series × 2, Musk-verse set | 944,547 | ≈ $0.009 | no |
| Vault fill, per stock: approve + KyberSwap + approve + restock | ≈ 650,000 × 2 | ≈ $0.013 | no (gas) |
| **Vault seed:** $30 TSLAc + $30 SPCXc | | **$60 USDC** | the free part, via `--sweep-only` |
| **VRF subscription balance** | | **0.002 ETH ≈ $3.25** | yes, by the subscription owner |
| Gas headroom (spikes, retries) | | ≈ 0.001 ETH ≈ $1.60 | yes |
| **Send to the deployer** | | **60 USDC + 0.0035 ETH ≈ $65.70** | |

**Per rip**, paid by the user: approve 55,437 gas + buyPack ≈ 441,424 gas (about $0.005), plus the pack price. No ETH
fee: Chainlink's fulfillment (proof check, callback, mint) is charged to Goral's subscription in native ETH. That is gas
times 1.6 (the 60% native premium in `s_config`) plus an L1 data fee; at Base's gas prices this is estimated at well
under a cent per rip. The rehearsal could not measure a real fulfillment because no Chainlink node answers a fork.
**Watch the subscription balance** after the first rips and top it up from Chainlink's VRF app.

**Why only $60 of stock:** a pack sells only while the free reserve covers every card at the top rarity. Starter:
3 × $0.33 × 25 = $25 of a stock per open pack. $30 of each stock lets one pack of each be open at a time, and each
fulfillment releases its lock within a few blocks. The 1,000× Foil series and the holders-only packs need $1,000 of a
stock per open pack: create them once revenue has grown the vault (`createSeries` with `FOIL_ODDS` or `HOLDER_ODDS`, then
`setSeriesGate`).

### x402 and the agent (optional, hosted server only)
| Wallet | Fund with | Why |
|---|---|---|
| relay (`data/mainnet/relay.key`) | 5 USDC + 0.0005 ETH | buys x402 packs before the payer's USDC settles to it |
| facilitator (`data/mainnet/facilitator.key`) | 0.0003 ETH | submits `transferWithAuthorization` for x402 payments |
| agent (`data/mainnet/agent.key`) | 3 USDC | the chat agent's daily gift budget over x402 |

## Before anything is sent
1. **Builder Code:** register at base.dev and set `BASE_BUILDER_CODE`.
2. **Host** behind Cloudflare so `cf-ipcountry` reaches the geo gate. The mainnet compose sets `GORAL_REQUIRE_COUNTRY=1`.
3. **Check** that `/api/health` shows `network: mainnet`, the real builder code, and `vrf.fulfiller: Chainlink VRF nodes`.
4. **Optional:** `CDP_API_KEY` (gas sponsorship), `ANTHROPIC_API_KEY` (the agent), `FARCASTER_ACCOUNT_ASSOCIATION`
   (the Base App / Farcaster mini app), `BANKR_API_KEY`, `O1_API_KEY`. Each shows "Setup required" until it is set;
   nothing is faked.

## If something goes wrong
- **Pause sales:** `setSeriesLive(id, false)`. Cards, sells, redeem, gifts and sets keep working.
- **VRF stalls** (for example an empty subscription): any pack can be refunded after 24 h (`refundStuck`), and a
  Secret Santa deal with `cancelStuck`. Top up the subscription first.
- **Stale Chainlink price** (more than 4 days old): `buyPack` and `giftPack` refuse it.

## Verify on Basescan
The deploy prints the exact `forge verify-contract` line for Goral; the other three follow the same pattern. It needs
`ETHERSCAN_API_KEY` (an Etherscan v2 key covers Basescan).

## Traction rules
Official Rules §13: no rips between our own wallets are counted or reported as traction.
