# Goral: testing

All counts below come from real runs on **Nov 29 2026**. Every test that touches a chain runs against a fork of Base
mainnet, using the real contracts: Circle's USDC, Coinbase's B20 stocks, the Chainlink equity feeds, Uniswap v3,
KyberSwap's routes and Pyth Entropy v2. No chain client is mocked.

| Suite | Command | Result |
|---|---|---|
| Contracts on a Base fork | `cd packages/contracts && ~/.foundry/bin/base-forge test` | **22 / 22 pass** (one fuzz test, 256 runs) |
| Core (odds tables, EV, draw, Builder Code) | `cd packages/core && npx vitest run` | **4 / 4 pass** |
| Server units (geo and age gate, paymaster decoding, key reader) | `cd packages/server && npx vitest run` | **7 / 7 pass** |
| End to end on a base-anvil fork (server, keeper, x402, MCP, agent) | `scripts/fork-up.sh`, start the server, then `cd packages/server && npx tsx scripts/e2e.ts` | **17 / 17 pass** ([proof/fork-e2e.json](docs/proof/fork-e2e.json)) |
| UI tour in Chromium (phone 375 + desktop 1440) | `node scripts/ui-tour.mjs --video` | **8 / 8 pass** (screenshots in [docs/shots](docs/shots)) |
| Mainnet rehearsal: the exact `--yes` path on a fork | `scripts/mainnet-dryrun.sh` | **pass** ([proof/mainnet-dryrun.json](docs/proof/mainnet-dryrun.json)): deploy, Starter series, KyberSwap vault fill, a rip against Pyth's default provider (Entropy #612164), the 24 h refund |
| **Total** | | **58 / 58** plus the rehearsal |

**Why base-forge:** Coinbase's B20 stock tokens use Base-specific code that stock Foundry can't execute
(`OpcodeNotFound`), so the contract tests and the fork use Base's own Foundry build (`foundryup --network base`).

## Contract tests (`packages/contracts/test/Fork.t.sol`)
The tests fork Base mainnet at block 63,731,900. Pyth's keeper doesn't watch a fork, so the tests register their own
provider on the real Entropy contract, with a hash chain, the same way any provider registers.

- **Draw and backing**
  - `test_rip_drawsFromEntropyAndBacksEveryCard`: Entropy's random number equals `keccak(user ‖ provider ‖ 0)`; every
    card's rarity equals `drawRarity`; units = base × multiplier; committed stock is exact.
  - `test_unitsMatchDollarValue`: a 1× card holds $0.20 of NVDA at the Chainlink price and the B20 multiplier (±2 µUSD).
- **Odds**
  - `test_oddsFrozenAndEvPublished`: EV 9213 bps; the odds hash.
  - `test_createSeries_rejectsBadOdds`: weights must sum to 1e6, multipliers must ascend, owner only.
  - `test_drawDistribution`: 40,000 draws fall within the published odds.
  - `testFuzz_drawAlwaysValid`.
- **Solvency**
  - `test_soldOut_whenReserveCannotCoverFiveGrails`.
  - `test_manyPacks_stayFullyBacked`: 12 packs, committed = Σ card units.
- **Cards**
  - `test_redeem_burnsCardAndPaysStock`.
  - `test_trade_thenNewHolderRedeems`.
  - `test_approvedOperatorRedeemsToHolder`: the stock goes to the holder, not the operator.
  - `test_giftPack_toAnotherWallet`.
  - `test_tokenUriIsOnChainJson`.
- **Sets:** `test_claimSet_growsEachCard` (+10%, no reuse, wrong stock refused, not-holder refused).
- **Stuck packs and attacks**
  - `test_refundStuckPack`.
  - `test_attack_fakeCallbackRefused`: anyone but Entropy; Entropy for a request we never made.
  - `test_attack_ownerCannotTakeBackedStockOrPendingUsdc`.
- **Fees and checks**
  - `test_sponsoredRip_usesContractEth`.
  - `test_excessEthRefunded`.
  - `test_stalePriceRefused` (a feed older than 4 days).
  - `test_pausedSeriesRefused`.
  - `test_restock_withStockBoughtOnUniswap`: a real swap on Uniswap v3, then restock.

## End to end (`packages/server/scripts/e2e.ts`), Nov 29 2026 08:30 UTC
Run on a base-anvil fork at head 63,743,348, against Goral at `0x400533cB52d9dA46C9ad6ee4b7C2A52ac5ca3486` (fork).
The fork deploy filled the vault by buying $3,500 of each stock on KyberSwap's live routes, executed on the fork:
23.34 NVDAc, 8.74 TSLAc, 26.22 SPCXc, 9.74 AAPLc ([proof/fork-deploy.log](docs/proof/fork-deploy.log)).

| # | Step | Result |
|---|---|---|
| 1 | Server healthy on the fork | Entropy provider `0x1eAD…423e` (our own, fork) |
| 2 | Four packs, EV 92.13%, each covered by the vault | Each covers 3 open packs at the five-Grail lock |
| 3 | Fork faucet | ETH set, 25 USDC moved from a real holder |
| 4 | Geo gate | US 451 (`geo_blocked`), no statement 451, allowed 200 |
| 5 | Rip the NVIDIA pack from a user wallet | 5 cards (2 Uncommon, 3 Common); buy `0x9d5f9328…` |
| 6 | Builder Code on the buy | `["bc_goral_fork"]` read back from the tx input (a fork test code; the real one is Nick's) |
| 7 | Flip every card from Entropy's events | 5 / 5 match |
| 8 | Rip Tesla and SpaceX packs | `0xf0f9d644…` |
| 9 | Claim Musk-verse | TSLA #6 25,076 → 27,583 units, SPCX #11 75,581 → 83,139 (+10%); `0x6a2cd61a…` |
| 10 | Redeem | card #1 burned, 0.00133607 NVDAc delivered; `0x7c69652a…` |
| 11 | Trade, then the new holder redeems; the old holder can't | `0xef03a465…` |
| 12 | x402 terms | 402 with a `payment-required` header |
| 13 | x402 rip by a wallet with only USDC and 0 ETH | the relay bought pack 4 for it; USDC settled on chain; `0x1c7f5f1c…` |
| 14 | MCP over the protocol | 6 tools; `goral_verify_card` match = true |
| 15 | Claude Haiku agent | tools `list_packs`, `pack_odds`; answered 1 in 50,000 per card and the EV |
| 16 | Paymaster | outside target 400; Goral target 503 "Setup required: CDP_API_KEY" |
| 17 | Solvency | every stock: vault ≥ committed |

## Draws seen on the fork
Of the first 40 cards drawn (8 packs), 3 were Uncommon and the rest Common. At the published 28.7% non-Common rate,
about 11.5 were expected, so this sample came out unlucky.

Every one of those cards re-derives exactly from Entropy's events (Flip), and the draw function passes the 40,000-sample
distribution test, so nothing points at a bias. We note it rather than hide it. A Grail (1 in 50,000) has not been
pulled, and none is staged anywhere.
