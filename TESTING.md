# Goral: testing

All counts below come from real runs on **Nov 29 2026**. Every test that touches a chain runs against a fork of Base
mainnet, using the real contracts: Circle's USDC, Coinbase's B20 stocks, the Chainlink equity feeds, Uniswap v3,
KyberSwap's routes and Pyth Entropy v2. No chain client is mocked.

| Suite | Command | Result |
|---|---|---|
| Contracts on a Base fork | `cd packages/contracts && ~/.foundry/bin/base-forge test` | **22 / 22 pass** (one fuzz test, 256 runs) |
| Core (odds tables, EV, draw, Builder Code) | `cd packages/core && npx vitest run` | **4 / 4 pass** |
| Server units (geo and age gate, paymaster decoding, key reader) | `cd packages/server && npx vitest run` | **7 / 7 pass** |
| End to end on a base-anvil fork (server, keeper, x402, MCP, agent) | `scripts/fork-up.sh`, start the server, then `cd packages/server && npx tsx scripts/e2e.ts` | **18 / 18 pass** ([proof/fork-e2e.json](docs/proof/fork-e2e.json)) |
| UI tour in Chromium (phone 375 + desktop 1440) | `node scripts/ui-tour.mjs --video` | **8 / 8 pass** (screenshots in [docs/shots](docs/shots)) |
| Mainnet rehearsal: the exact `--yes` path on a fork | `scripts/mainnet-dryrun.sh` | **pass** ([proof/mainnet-dryrun.json](docs/proof/mainnet-dryrun.json)): deploy, Starter series, KyberSwap vault fill, a rip against Pyth's default provider (Entropy #612164), the 24 h refund |
| **Total** | | **59 / 59** plus the rehearsal |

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

## End to end (`packages/server/scripts/e2e.ts`), Nov 29 2026 10:47 UTC
Run on a base-anvil fork at head 63,793,625, against Goral at `0x2425289Bd48c1f44fDFCaaE48284a9aB3535bEA0` (fork), by
`FILM_E2E=1 FILM_TOUR=1 scripts/film-session.sh` (fork, fresh deploy, e2e, UI tour, film capture, all stopped after).
The fork deploy filled the vault by buying $3,500 of each stock on KyberSwap's live routes, executed on the fork:
23.44 NVDAc, 8.79 TSLAc, 26.45 SPCXc, 9.75 AAPLc. Full output: [proof/fork-e2e.json](docs/proof/fork-e2e.json).

| # | Step | Result |
|---|---|---|
| 1 | Server healthy on the fork | Entropy provider `0x1eAD…423e` (our own, fork) |
| 2 | Four packs, EV 92.13%, each covered by the vault | Each covers 3 open packs at the five-Grail lock |
| 3 | Price history from each stock's real Chainlink feed | 60 rounds each: NVDA $151.53 → $149.61, TSLA $377.18 → $398.78, SPCX $124.29 → $132.31, AAPL $348.85 → $358.33 |
| 4 | Fork faucet | ETH set, 25 USDC moved from a real holder |
| 5 | Geo gate | US 451 (`geo_blocked`), no statement 451, allowed 200 |
| 6 | Rip the NVIDIA pack from a user wallet | 5 cards (1 Rare, 4 Common); buy `0xaad24c00…` |
| 7 | Builder Code on the buy | `["bc_goral_fork"]` read back from the tx input (a fork test code; the real one is Nick's) |
| 8 | Flip every card from Entropy's events | 5 / 5 match (rolls 111,183 / 158,879 / 939,594 → Rare / 378,347 / 230,333) |
| 9 | Rip Tesla and SpaceX packs | `0x39e9e3e9…` |
| 10 | Claim Musk-verse | TSLA #6 50,153 → 55,168 units, SPCX #11 75,581 → 83,139 (+10%); `0x787abc89…` |
| 11 | Redeem | card #1 burned, 0.00066803 NVDAc delivered; `0xe8a94a92…` |
| 12 | Trade, then the new holder redeems; the old holder can't | `0x06cf7645…` |
| 13 | x402 terms | 402 with a `payment-required` header |
| 14 | x402 rip by a wallet with only USDC and 0 ETH | the relay bought pack 4 for it; USDC settled on chain; `0x51bbca41…` |
| 15 | MCP over the protocol | 6 tools; `goral_verify_card` match = true |
| 16 | Claude Haiku agent | tools `list_packs`, `pack_odds`; answered 1 in 50,000 per card |
| 17 | Paymaster | outside target 400; Goral target 503 "Setup required: CDP_API_KEY" |
| 18 | Solvency | every stock: vault ≥ committed |

## Draws seen on the fork
Of the first 40 cards drawn (8 packs), 3 were Uncommon and the rest Common. At the published 28.7% non-Common rate,
about 11.5 were expected, so this sample came out unlucky.

The film capture of Nov 29 10:50 UTC (a fresh fork) then drew 4 packs on camera with 12 non-Common cards out of 20,
including a **Tesla Legendary 25×** (1 in 1,000 per card) and a SpaceX Super Rare 5×; the e2e's NVIDIA pack drew one
Rare. Over all 65 cards logged here that is 16 non-Common (24.6%) against the published 28.7%, inside normal chance.
Every pull is in `test-results/film/marks.json` (`ripLog`).

Every one of those cards re-derives exactly from Entropy's events (Flip), and the draw function passes the 40,000-sample
distribution test, so nothing points at a bias. We note it rather than hide it. A Grail (1 in 50,000) has not been
pulled, and none is staged anywhere.
