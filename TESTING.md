# Goral testing

Every test that touches a chain runs on a fork of **Base mainnet** against the real contracts: Circle's USDC, Coinbase's
B20 stocks, Chainlink's equity feeds, **Chainlink's VRFCoordinatorV2_5**, Uniswap v3 and KyberSwap's routes. Nothing is
mocked, and no callback is pranked.

Chainlink's VRF nodes don't watch a fork, so the tests and the fork deploy register a **fork-only proving key on the real
coordinator** (impersonating its owner Safe, fork only). Fulfillments carry real VRF proofs made by
`packages/core/src/vrf.ts`, and the coordinator verifies them on chain exactly as it does for Chainlink's nodes. A forged
proof is rejected (`test_attack_forgedProofRejectedByCoordinator`).

## December 9, 2026 · unit suites after the polish round

| Suite | Result | Reproduce |
|---|---:|---|
| Core (odds tables, draw boundaries, series and sets, Builder Codes, VRF math) | 23/23 | `pnpm --filter @goral/core test` |
| HTTP server (geo gate, paymaster, RPC and key handling, agent tool safety, share cards) | 16/16 | `pnpm --filter @goral/server test` |
| MCP over in-memory transport (tools, address check, Setup required, spending opt-in, server errors) | 5/5 | `pnpm --filter @goral/mcp test` |
| Web (plurals, odds, dollars, times, plain-word errors) | 10/10 | `pnpm --filter @goral/web test` |
| Foundry, pinned Base state | 38/38 (contracts unchanged since December 3) | `pnpm test:contracts` |
| End to end, fresh Base mainnet fork (block 68,284,185 on the first run) | 30/30, twice | `E2E_NO_AGENT=1 E2E_TOUR=1 sh scripts/e2e-session.sh` |
| Product tour at 375 and 1440 px, in installed Chrome | 15/15 | the same command with `GORAL_BROWSER_CHANNEL=chrome` |

## Submission verification · December 3, 2026 (IST)

**105 of 105 checks passed.** The fork receipt collection ended December 2 at 22:21:47 UTC (December 3 at 03:51 IST). The final run forked Base at block 65,297,556 and ended at local block 65,297,726. Contract bytecode, six local addresses, transaction hashes, results and UI step names can be checked from the code and the run record. [Fork receipts and Chromium results](docs/proof/submission-fork.json) · [Contract source](packages/contracts/src)

| Suite | Result | Reproduce |
|---|---:|---|
| Foundry, pinned Base state at block 63,731,900 | 38/38 | `pnpm test:contracts` |
| Core | 8/8 | `pnpm --filter @goral/core test` |
| HTTP server | 11/11 | `pnpm --filter @goral/server test` |
| MCP over in-memory transport | 3/3 | `pnpm --filter @goral/mcp test` |
| End to end, fresh Base fork | 30/30 | `E2E_NO_AGENT=1 E2E_TOUR=1 sh scripts/e2e-session.sh` |
| Chromium product tour, 375 and 1440 px | 15/15 | Same command. The UI runs before the time-dependent API checks. |

All four TypeScript workspaces passed `pnpm typecheck` and the Vite production build passed. Row 10 validates that claiming a set grows current holdings while preserving the pack receipt. Row 21 validates the missing-credential chat message. This cost-free run uses no paid model API. The earlier credentialed run includes a real odds-tool response. [Current record](docs/proof/submission-fork.json) · [Earlier full-agent record](docs/proof/fork-e2e.json)

The shared pack opened at its own ID and linked to a verified card at both widths. Additional browser checks followed the fairness anchors, Tesla’s shelf link and the NVIDIA club’s holder-series link at both widths. The original long hash on the proof page now wraps. Measured horizontal overflow was 0 px at each width. [375 px proof page](docs/shots/25-draw-proof-375.jpg) · [1440 px proof page](docs/shots/25-draw-proof-1440.jpg)

### Live URLs checked

| Service | Observed result |
|---|---|
| [Quest](https://www.base.org/stocksmaxxing), [rules](https://www.base.org/stocksmaxxing/rules), [linked application](https://docs.google.com/forms/d/e/1FAIpQLSeS8uKavZzuH9-vB6bq3oaOsnxTDsrcLtekLBipzW-9x2A3HQ/viewform) | HTTP 200. Deadline and form discrepancy appear in the [audit](docs/SUBMISSION-GAPS.md). |
| [Public repo](https://github.com/nickthelegend/goral) and [raw public receipts](https://raw.githubusercontent.com/nickthelegend/goral/fdf96097db21b4d4fd516f9c728b2fd9fad1c848/docs/proof/fork-e2e.json) | HTTP 200, public main at fdf9609 and 28/28 baseline checks. |
| [Coinbase stocks](https://api.coinbase.com/v1/tokenized-stocks?page_size=500) and [chain registry](https://api.coinbase.com/v1/tokenized-stocks/chains) | HTTP 200, 445 registry records at check time, chain list contained 8453. |
| [BaseStonk NVIDIA community pairs](https://api.basestonk.io/api/v1/launchpad/tokens?pair=0xb20000000000000000000078ee7ce2fE4908108C&limit=1) | HTTP 200, 206 pairs at check time. These are registry figures from the partner. |
| [Base Sepolia RPC](https://sepolia.base.org) | JSON-RPC returned chain ID 84532. All eight configured token/feed addresses returned empty bytecode. [Pinned snapshot](docs/proof/base-sepolia.json) |
| Base mainnet RPC and contract explorer | Read-only RPC returned bytecode at the 11 addresses in the README, and their Blockscout address pages returned 200. [Dependency table](README.md#deployments) |
| Local `http://127.0.0.1:8780` | Home, health, packs, stats, registry, partner API, pack share image/page and card-proof endpoints served the running fork. Seven series were listed. The fork and server stopped after the run. |

**BLOCKED for a public deployment.** Nick needs issuer-confirmed Base Sepolia stock inventory, feeds, a designated test-funded signer, VRF funding, test USDC and a sell route. The public demo, genuine entrant details, dated posts and form receipt are tracked separately. [Testnet check](docs/proof/base-sepolia.json) · [Entrant handoff](docs/NICK.md)

## Collector release · December 1

The locked Foundry run (`pnpm test:contracts`) passed **38/38** at Base block 63,731,900, including a mixed-stock trade fulfilled through Chainlink’s coordinator. Six new tests cover the draw and stock reservation, invalid inputs, timeout restoration, escrow settlement and redemption, the lifetime drop cap and time boundaries, and the soulbound achievement. Core and server units passed **8/8** and **9/9**. All four TypeScript workspaces passed typechecking. Goral’s runtime is **21,960 bytes**.

The fresh deployment passed **30/30** e2e checks and **15/15** Chromium tour steps. The e2e reads back the new owner and backing after a USDC market purchase, the drop issuance counter, and Flip’s winning trade input. The browser tour buys limited packs, selects and burns five matching cards, opens the resulting proof, claims a badge and lists a real card. [Fork transaction evidence](docs/proof/fork-e2e.json) · [Tour screenshots](docs/shots)

| Flow | 375 px | 1440 px |
|---|---|---|
| Limited drop | [Phone](docs/shots/20-limited-drop-375.jpg) | [Desktop](docs/shots/20-limited-drop-1440.jpg) |
| Trade-up selection | [Phone](docs/shots/21-trade-up-375.jpg) | [Desktop](docs/shots/21-trade-up-1440.jpg) |
| Trade-up proof | [Phone](docs/shots/22-trade-proof-375.jpg) | [Desktop](docs/shots/22-trade-proof-1440.jpg) |
| Profile showcase | [Phone](docs/shots/23-profile-375.jpg) | [Desktop](docs/shots/23-profile-1440.jpg) |
| Card market | [Phone](docs/shots/24-card-market-375.jpg) | [Desktop](docs/shots/24-card-market-1440.jpg) |

## Historical baseline (November 30)
| Suite | Command | Result |
|---|---|---|
| Contracts (base-forge on a Base fork, proofs over ffi) | `cd packages/contracts && ~/.foundry/bin/base-forge test` | **32 / 32** |
| Core (odds, Builder Codes, VRF math) | `cd packages/core && npx vitest run` | **8 / 8** |
| Server units (gate, paymaster, key reader, share-card layouts and caption cleaning) | `cd packages/server && npx vitest run` | **9 / 9** |
| End to end on a fresh fork (server, VRF keeper, sells, gifts, circles, clubs, share cards, partners, x402, MCP, agent) | `sh scripts/e2e-session.sh` | **28 / 28** ([proof/fork-e2e.json](docs/proof/fork-e2e.json)) |
| UI tour in Chromium at 375 px and 1440 px | `E2E_TOUR=1 sh scripts/e2e-session.sh` | **14 / 14** ([docs/shots](docs/shots)) |
| **Total** | | **91 / 91** |
| Mainnet rehearsal: the exact `--yes` path on a fork | `sh scripts/mainnet-dryrun.sh` | **pass** ([proof/mainnet-dryrun.json](docs/proof/mainnet-dryrun.json)) |

The e2e warps the fork's clock 60 days (the gift expiry), so every run gets its own fresh fork: `e2e-session.sh` starts
it, deploys, runs and stops everything under the machine-wide chain lock.

## Contracts (32)
`test/Fork.t.sol` at Base block 63,731,900:
- **Draw and VRF:**
  - `test_rip_drawsFromChainlinkVrfAndBacksEveryCard`: requestId = keccak(keyHash, preSeed); USDC only; every card
    re-derived; committed = drawn units.
  - `test_randomWordIsTheVrfOutputWord`: word = keccak(keccak(3, γ), 0).
  - `test_attack_forgedProofRejectedByCoordinator`.
  - `test_attack_onlyCoordinatorCanFulfil`.
  - `test_drawDistribution` (40,000 slots) and `testFuzz_drawAlwaysValid`.
- **Value and odds:**
  - `test_unitsMatchDollarValue`;
  - `test_oddsFrozenAndEvPublished`;
  - `test_createSeries_rejectsBadOdds`;
  - `test_soldOut_whenReserveCannotCoverFiveGrails`;
  - `test_stalePriceRefused`;
  - `test_pausedSeriesRefused`;
  - `test_manyPacks_stayFullyBacked`.
- **Cards:**
  - `test_redeem_burnsCardAndPaysStock`;
  - `test_trade_thenNewHolderRedeems`;
  - `test_claimSet_growsEachCard`;
  - `test_tokenUriIsOnChainJson`;
  - `test_attack_ownerCannotTakeBackedStockOrPendingUsdc`.
- **Instant sell:**
  - `test_sellCard_paysUsdcFromARealSwap`: a real Uniswap v3 swap, with the holder paid.
  - `test_sellCard_slippageAndRouterGuards`: the minimum, the allowlist, overspend and non-holder all revert, and the
    card is untouched.
- **Gifts:**
  - `test_giftPack_sealedUntilUnlock_thenRecipientRips` (an ineligible rip is refused);
  - `test_giftPack_expiredRefundsTheGiverCleanly`;
  - `test_giftPack_unlockNow_expiresSixtyDaysAfterGiving`;
  - `test_giftCard_timeLocked_claimOrCancel`;
  - `test_regift_sealedPackThenRip`;
  - `test_refundStuckGift_paysTheRecipient`;
  - `test_refundStuckPack`.
- **Secret Santa:**
  - `test_secretSanta_dealsEveryPackToSomeoneElse` (VRF through the coordinator);
  - `test_secretSanta_tooFewMembersRefundsEveryone`.
- **Clubs and perks:**
  - `test_holderClub_joinProvePerkThenLoseAfterSelling`: Base's "stockholder clubs" brief in one test. A wallet joins
    by holding a card, buys a holders-only pack, sells every card through a real swap, is dropped by a third wallet, and
    the perk closes.
  - `test_reactions_onePerWalletPerPack`.
  - `test_clubs_openClosedInvite`.

The November 30 Goral runtime was 24,366 bytes, under the 24,576-byte EIP-170 limit (`forge build --sizes`).

## End to end (28), Nov 29 2026 15:14 UTC, fresh fork at head 63,873,356
Run against Goral `0xF239C1A7571FD5837EA994D9545ED756Cc02A4aD` (fork). Every row and tx hash is in the proof file.

| # | Step | Result |
|---|---|---|
| 1 | Server healthy; VRF on Chainlink's coordinator | `0xd5D5…F634`, fork-registered key |
| 2 | Four Foil series (EV 92.13%) and two holders-only perks (97.05%) | covered by the vault |
| 3 | Chainlink: all 13 equity feeds on Base, live | NVDA $151.42, TSLA $401.04, GOOGL $277.49, …; NVDA 60 rounds |
| 4 | Fork faucet | 4 wallets funded |
| 5 | Geo gate | US 451, no statement 451, allowed 200 |
| 6 | Rip NVIDIA, VRF request → keeper proof → coordinator → mint | pack 4: Common, Rare, Common, Common, Common; ETH only for gas |
| 7 | Builder Code in the buy's calldata | `["bc_goral_fork"]` |
| 8 | Flip: proof re-checked off chain, then word → roll → rarity | all 5 match (roll 929,224 → Rare) |
| 9–11 | Tesla + SpaceX rips; Musk-verse set +10%; redeem | NVDAc delivered |
| 12 | **Instant sell** through KyberSwap | quoted $0.1001, minimum $0.0951, received $0.1001 |
| 13 | Trade, then the new holder redeems; the old holder can't | ✓ |
| 14 | Basename resolves for gifting | jesse.base.eth → 0x2211…7DA9 |
| 15 | Reactions on chain, in the feed and leaderboards | 🔥 1, 🐐 1 |
| 16 | Share card 1200×630 PNG, share page with og + fc:miniapp, manifest | ✓ |
| 17 | BaseStonk coins per stock; Coinbase registry | NVDA 204, TSLA 41, SPCX 95, AAPL 51; 435 stocks |
| 18–19 | x402 terms; an agent with only USDC rips over x402 | settled |
| 20 | MCP over the protocol | 9 tools; verify match |
| 21 | Claude Haiku with visible tool calls | `list_packs`, `pack_odds` |
| 22 | Paymaster proxy | outside target 400; Setup required without `CDP_API_KEY` |
| 23 | **Holder club**: join by holding, perk pack, sell out, dropped, perk closed | ✓ |
| 24 | **Sealed gift**, locked 2 min: not early, not by others, ripped after | 5 cards to the friend |
| 25 | **Time-locked card gift** | claimed after unlock |
| 26 | **Secret Santa**: 3 wallets, VRF deals one cycle | nobody got their own; a receiver ripped |
| 27 | Solvency for every stock | vault ≥ committed |
| 28 | **Expired gift** (60 days): the giver reclaims every cent; the recipient's rip reverts | $1.00 back |

## UI tour (14)
`scripts/ui-tour.mjs` drives the real app in Chromium and checks that no route scrolls horizontally at 375 px:
- **Phone (375 px):** landing; shelf; fork wallet and test USDC; odds; tear; statement; the VRF reveal; total; binder;
  instant sell; a gift to jesse.base.eth locked 3 days; a Secret Santa circle; an on-chain reaction; the agent.
- **Desktop (1440 px):** landing (full page); packs; a club; leaderboards; Flip with the proof re-checked.

Screenshots: [docs/shots](docs/shots).

## Draws seen
Every card logged here re-derives exactly from its VRF proof (Flip). Draws are chance: v1's first 40 cards ran unlucky
(3 non-Common) and its film capture ran lucky; neither is staged.
