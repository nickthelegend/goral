# Goral: mainnet runbook

**Nothing has been sent on Base mainnet.** Nick funds one address and runs one command; everything below already ran on
a base-anvil fork of Base mainnet (`scripts/mainnet-dryrun.sh`, proof in
[proof/mainnet-dryrun.json](proof/mainnet-dryrun.json)).

## The go-live in one command
From `packages/server`:

```bash
GORAL_NETWORK=mainnet npx tsx scripts/deploy.ts
```
**Dry run.** It reads Base mainnet only and prints:
- the deployer address (`data/mainnet/deployer.key`, created on first run, 0600, never printed; separate from every
  fork key);
- its balances and what it needs.

On Nov 29 it printed deployer **`0x06Fe2e805B69C7Bcc1596D52f67d87B7BFaE266E`**, needing ≈ 0.0041 ETH and 60 USDC.

```bash
GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH BASE_BUILDER_CODE=<code from base.dev> npx tsx scripts/deploy.ts --yes
```
- **Refuses** without the opt-in, and while the deployer is short of ETH or USDC.
- **Deploys** Goral with Pyth's default Entropy provider.
- **Seeds:**
  - lists the four stocks;
  - creates the **Starter** series (Tesla and SpaceX; 3 cards for $1; 0.6× to a 25× Grail; EV 92.07%);
  - adds the Musk-verse set.
- **Fills the vault:** buys `GORAL_SEED_USD` (default $30) of TSLAc and of SPCXc on KyberSwap's best route, then
  restocks.
- **Sponsor fund:** pays 100 Entropy fees into it.
- **Writes** `deployments/mainnet.json` and `docs/proof/mainnet.json` with Basescan links, and fills the README row.
- **Prints** the Basescan verify command.

At the end of the event:
```bash
GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH npx tsx scripts/deploy.ts --sweep-only --return <your address>
```
This sends pack revenue USDC and the vault's **free** stock back. Cards keep their stock: the contract can't release it.

## Budget (live prices, Nov 29 2026 08:39 UTC)
Prices:
- Base gas 0.006 gwei;
- ETH $1,625.58 (Chainlink ETH/USD on Base);
- Pyth Entropy fee for 1,000,000 callback gas: 0.00002 ETH ($0.0325).

Gas figures are measured: the fork deploy log ([proof/fork-deploy.log](proof/fork-deploy.log)) and the contract gas report.

| Line | Gas | Cost | Refundable? |
|---|---|---|---|
| Deploy Goral (21.4 KB runtime) | 4,922,341 | $0.048 + L1 data ≈ $0.0002 | no |
| addStock × 4 | 424,008 | $0.0041 | no |
| createSeries × 2 | ≈ 350,962 | $0.0034 | no |
| addSet (Musk-verse) | 145,219 | $0.0014 | no |
| Fill the vault: per stock, approve + KyberSwap swap + approve + restock | ≈ 636,000 | $0.0062 × 2 | no (gas) |
| **Vault seed** $30 TSLAc + $30 SPCXc | — | **$60 USDC** | the free part, via `--sweep-only`; stock inside cards belongs to their holders |
| **Sponsor fund** (100 Entropy fees for x402 rips and ETH-less wallets) | 21,000 | **0.002 ETH = $3.25** | yes (`withdrawEth`) |
| Headroom for gas spikes (10×) | — | ≈ 0.0015 ETH = $2.40 | yes |
| **Total to send to the deployer** | | **60 USDC + 0.0045 ETH ≈ $67.30** | |

Per rip, paid by the user:
- approve 55,437 + buyPack ≈ 441,311 gas ≈ $0.0048;
- the Entropy fee $0.0325 (or the sponsor fund pays it);
- the pack price.

Pyth's keeper pays the reveal and the mint (≈ 596,000 gas), covered by the Entropy fee.

**Why only $60 of stock:** a pack sells only while the free reserve covers every card at the top rarity. Starter:
3 × $0.33 × 25 = $25 of a stock per open pack. $30 of each stock lets one pack of each be open at a time, and each
reveal releases its lock within a block or two. The 1,000× Foil series (5 cards) needs $1,000 of a stock per open pack;
create it only once revenue has grown the vault (`createSeries` with `FOIL_ODDS`).

### x402 and the agent (optional, hosted server only)
| Wallet | Fund with | Why |
|---|---|---|
| relay (`data/mainnet/relay.key`) | 5 USDC + 0.0005 ETH | buys x402 packs before the payer's USDC settles to it |
| facilitator (`data/mainnet/facilitator.key`) | 0.0003 ETH | submits `transferWithAuthorization` for x402 payments |
| agent (`data/mainnet/agent.key`) | 3 USDC | the chat agent's daily gift budget over x402 |

Run `GORAL_NETWORK=mainnet npx tsx src/main.ts` once; `/api/health` prints all three addresses.

## Before anything is sent
1. **Builder Code:** register at base.dev and set `BASE_BUILDER_CODE`. Every rip, approve, redeem and claim then carries
   it (ERC-8021, read back in the fork e2e).
2. **Host** behind Cloudflare so `cf-ipcountry` reaches the geo gate. The mainnet compose sets `GORAL_REQUIRE_COUNTRY=1`.
3. **Check** that `/api/health` shows `network: mainnet`, `rpc: Base public RPC`, the real builder code, and
   `entropy.revealer: Pyth Fortuna`.
4. **Optional:** `CDP_API_KEY` (gas sponsorship for Base Account users) and `ANTHROPIC_API_KEY` (the agent). Without
   them each shows "Setup required"; nothing is faked.

## If something goes wrong
- **Pause sales:** `setSeriesLive(id, false)` from the deployer. Cards, redeem and sets keep working.
- **Entropy stalls:** each pack can be refunded by anyone after 24 h (`refundStuck`). The rehearsal proves it.
- **Stale Chainlink price** (more than 4 days old): `buyPack` refuses it by itself.

## Verify on Basescan
`forge verify-contract <address> src/Goral.sol:Goral --chain base --constructor-args …`. The deploy prints the exact
line. Needs `ETHERSCAN_API_KEY` (an Etherscan v2 key covers Basescan).

## Traction rules
Official Rules §13: no rips between our own wallets counted or reported as traction.
