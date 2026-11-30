# Goral: system design (v2)

Goral sells stock packs on Base. A buyer pays USDC. **Chainlink VRF v2.5** draws each card's rarity against odds frozen
when the series was created. Each card is an ERC-721 backed 1:1 by Coinbase tokenized stock (B20) held in the Goral
contract and valued by **Chainlink's equity feeds**.

Holders can keep a card, trade it, gift it (time-locked), sell it for USDC in one transaction, or burn it for the stock.
They can also send sealed packs, run Secret Santa circles, and join clubs that gate on holdings.

## 1. Components

| Component | Where | What it does |
|---|---|---|
| **Goral** | `packages/contracts/src/Goral.sol` (0.8.28, OZ 5.4, 24.4 KB) | The cards; pack sales and the stock vault with its five-Grail lock; the VRF request and `rawFulfillRandomWords`; sealed and time-locked gifts (`giftPack`, `ripGift`, `regift`, `cancelSealed`, `reclaimGift`); card gifts; `sellCard` through an allowlisted router; redeem; sector sets; holder-gated series (`seriesGate`, `cardsOfStock`); stuck refunds. The owner can set up and pause. It can't change odds, the VRF coordinator, or stock owed to cards. |
| **GoralCircles** | `GoralCircles.sol` (no owner) | Secret Santa. It buys one sealed pack per member through `giftPack`, asks VRF for a word, deals one cycle (Sattolo), and re-gifts each pack. With fewer than three members it cancels and refunds. |
| **GoralSocial** | `GoralSocial.sol` | Clubs (open, invite-only, or gated on holding a stock's card, with `dropNonHolder`) and one on-chain reaction per wallet per pack. |
| **GoralRenderer** | `GoralRenderer.sol` | `tokenURI` JSON (kept out of Goral for the code-size limit). |
| **Chainlink VRFCoordinatorV2_5** | `0xd5D517aB…F634` on Base | Verifies a VRF proof, charges Goral's native subscription and calls back. Mainnet uses Chainlink's 2 gwei lane. |
| **Chainlink equity feeds** | NVDA and TSLA 24/7 feeds; SPCX and AAPL 24/5 | Prices at purchase and live card values. Goral accepts a price up to 4 days old (`maxPriceAge`). |
| **Coinbase B20 stocks** | NVDAc, TSLAc, SPCXc, AAPLc | What cards hold. 8 decimals, plus `multiplier()` (shares per token). |
| **KyberSwap aggregator** | router `0x6131…37b5` | Restocks the vault (USDC → stock) and handles instant sells (stock → USDC, built with Goral as sender and recipient). |
| **Server** | `packages/server` (Node, Hono, viem) | Read API from an event indexer; the geo and age gate; the fork VRF keeper; sell quotes; share cards (sharp) and mini-app meta; partners (BaseStonk, Coinbase registry); x402 and its facilitator; the Claude Haiku agent; the paymaster proxy; Basenames; deploy and e2e. |
| **Web** | `apps/web` (Vite, React 19) | Seter night surfaces, crystal-purple art, Urbanist and Space Mono. Packs, rip, binder, gifts, Secret Santa, clubs, community, leaderboards, Flip, agent. A bottom tab bar on phones. Base Account on mainnet, a test wallet on the fork, the Farcaster / Base App mini-app SDK. |
| **MCP** | `packages/mcp` | The reads for any agent, plus `goral_rip` over x402 (opt-in, with a daily cap). |
| **Core** | `packages/core` | Addresses (cited), odds tables, the off-chain draw, VRF math (prove and verify), Builder Codes, ABIs. |

## 2. One rip

```
wallet ──approve(price, exact)──► USDC
wallet ──buyPack(series, to) + Builder Code──► Goral
  Goral: Chainlink price + B20 multiplier → unitsPerX; lock = unitsPerX × top multiplier × cards (else SoldOut)
         take USDC; coordinator.requestRandomWords(keyHash, subId, 3 confirmations, 1.5M gas, 1 word, native)
  Coordinator: preSeed = keccak(keyHash, Goral, subId, nonce); requestId = keccak(keyHash, preSeed); commitment stored
Chainlink node (fork: our keeper) ──fulfillRandomWords(proof, commitment)──► Coordinator
  Coordinator: seed = keccak(preSeed ‖ blockhash(request block)); VRF.sol verifies the proof for the registered key;
               output = keccak(3, γ); word = keccak(output, 0); charges the subscription; calls Goral
  Goral: slot s: roll = keccak(word, s) mod 1e6 → rarity by frozen weights; units = unitsPerX × multiplier; mint; release lock
```

**Flip** (`GET /api/card/:id/verify`):
1. Reads `RandomWordsRequested` from the draw transaction and the request block's hash.
2. Decodes the proof from the fulfillment transaction and checks it off chain: `u = c·pk + s·G`, `v = c·γ + s·H`,
   `c = hash(H, pk, γ, u, v)`.
3. Recomputes the output and compares it with the coordinator's `RandomWordsFulfilled`.
4. Recomputes the word, the roll and the rarity, and compares them with the card.

**On the fork.** Chainlink's nodes don't watch a fork, so the deploy registers a fork-only proving key on the real
coordinator (as its owner Safe, fork only) and the server's keeper fulfills with real proofs (`core/src/vrf.ts`). The
coordinator verifies them exactly as it does on mainnet. The contract fork tests do the same through ffi, and a forged
proof is rejected (`test_attack_forgedProofRejectedByCoordinator`).

## Collector transactions

Goral creates an immutable GoralActions module in its constructor. Both inherit GoralState. The entry points on Goral forward specific card operations into that module while the NFT, vault and storage stay at Goral. The Chainlink coordinator still calls Goral directly.

A trade-up burns five distinct NFTs owned by the caller. Goral keeps each input’s metadata and reserves the larger of its old backing and its potential next-tier allocation. One coordinator request covers the entire trade. The slot-zero roll divided by the public `INPUT_WEIGHT` selects one of the five ordered IDs. The minted card uses that input’s series, stock, original pricing snapshot and next-tier multiplier. Settlement releases all surplus reservations. A stuck request can restore all five original IDs with their backing and set-bonus flags. Grail is the highest tier and cannot be traded up.

GoralMarket escrows a listed card. A purchase binds the expected seller and six-decimal USDC price, pays the seller and transfers the NFT atomically. Listing and closing events maintain the displayed floors. A listing moves the NFT out of its holder’s wallet, so holder-only perks follow the actual owner.

Each limited series commits its opening time, exclusive closing time and lifetime pack cap at creation. A successful pack purchase or sealed gift consumes a serial. Refunds never reissue serials. Packs bought during the sale can still open after it closes. The fork deploy creates a seven-day, 100-pack First Edition.

GoralBadges implements ERC-5192. The badge ID encodes the wallet and milestone. Claims check current Goral ownership. A wallet keeps its badge if its collection later changes.

## 3. Money and solvency
- **Every card is fully backed.** `committed[stock]` = live cards' units + every unopened pack's lock (sealed, drawing,
  Secret Santa). The owner can withdraw only `balance − committed` and USDC beyond `pendingUsdc`.
- **Five-Grail lock.** A pack (sealed or not) sells only if the free reserve covers every card at the top rarity, so the
  top prize is bounded by the vault, not by hope. A small mainnet vault starts on Starter odds (25× top).
- **Instant sell.** `sellCard` burns the card, sets the router allowance to exactly its units, calls the allowlisted
  router, checks that at most those units left and that at least `minUsdcOut` arrived, then pays the holder. Anything
  unspent returns to the free reserve.
- **Gifts.** The USDC and the lock are taken at `giftPack`. `reclaimGift` is open to the giver 60 days after unlock, and
  "unlock now" counts from the moment the gift was given. A stuck rip refunds whoever the pack belongs to.
- **Holder perks.** Holders-only series use the same multipliers with more weight above Common: EV 97.05% against
  92.13%. Treasury revenue funds the difference.
- **Revenue and restock.** Pack USDC stays in Goral. The treasury withdraws it, buys stock on KyberSwap and calls
  `restock`; anyone can restock.

## 4. Data
The server indexes Goral, GoralCircles and GoralSocial events incrementally, reading the head uncached. That index feeds
the binder, gifts inbox, feed with reactions, leaderboards, club binders and circles. Every row comes from an event:
nothing is stored off chain. Prices come from Chainlink and are cached for 30 s. Share cards are rendered from the same
data.

## 5. Failure modes

| Failure | What happens |
|---|---|
| VRF never answers | The pack stays "drawing". After 24 h, `refundStuck` returns the price to the pack's recipient. A Secret Santa deal: `cancelStuck` refunds every member. |
| A forged or replayed fulfillment | The coordinator rejects the proof. Goral accepts callbacks only from the immutable coordinator, and only for an open request. |
| Chainlink feed stale (> 4 days) | `buyPack` and `giftPack` revert with `StalePrice`. The UI says sales pause until the feed updates. |
| Vault short of stock | `canBuy` is false, the shelf shows "Restocking", and `buyPack` reverts with `SoldOut(free, needed)`. |
| Bad sell route or price moved | `sellCard` reverts (`SlippageExceeded`, `OverSpent` or the router's own check). The card is untouched. |
| Server down | Every action is a plain contract call any wallet can make. Flip can be redone with `core/src/vrf.ts` and `draw.ts`. |
| US or blocked-country visitor | Every rip and sell route returns 451, before the x402 terms. Reads stay open. |
| Missing keys (Anthropic, CDP, Builder Code, Farcaster association, Bankr, o1) | Each shows "Setup required". Nothing is faked. |

## 6. Scaling path
- **Indexer.** The in-memory index rebuilds from the deploy block at start. Next: Postgres fed by the same events.
- **Vault.** A restock bot that buys stock with revenue when `packsCovered` drops, checking KyberSwap's quote against
  Chainlink before it sends.
- **More stocks.** 13 Chainlink equity feeds exist on Base. Adding a stock is `addStock` + `createSeries`.

## 7. Docker
`docker compose up -d --build` runs three services:
- `chain`: base-anvil forking Base mainnet;
- `deploy`: one shot, idempotent;
- `server`: API, web, agent, x402 and the VRF keeper.

The fork keeps chain id 8453 so USDC's EIP-3009 domain matches. Every fork key, including the VRF proving key, is
generated for the fork and holds nothing on Base.
