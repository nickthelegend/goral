# Goral: system design

Goral sells stock packs on Base. A buyer pays USDC; Pyth Entropy draws each card's rarity on chain against odds frozen
when the series was created; each card is an ERC-721 backed 1:1 by Coinbase tokenized stock (B20) held in the Goral
contract. Holders keep a card, trade it, or burn it to receive the stock.

## 1. Components

| Component | Where | What it does |
|---|---|---|
| **Goral contract** | `packages/contracts/src/Goral.sol` (Solidity 0.8.28, OpenZeppelin 5.4) | The ERC-721 cards, pack sales, the stock vault and its solvency lock, the Entropy callback, redeem, sector sets, and refunds for stuck packs. Owner functions can set up and pause only: odds can't change. |
| **Pyth Entropy v2** | `0x6E7D74FA7d5c90FEF9F0512987605a6d546181Bb` on Base | Commit–reveal randomness. Mainnet uses Pyth's default provider `0x52DeaA1c…6506`, revealed by Pyth's keeper (Fortuna). |
| **Chainlink equity feeds** | e.g. NVDA `0x04689a41…8513` | Stock price at purchase. Feeds hold the last close over weekends; Goral accepts a price up to 4 days old (`maxPriceAge`). |
| **Coinbase B20 stocks** | e.g. NVDAc `0xb200…108C` | What cards hold. 8 decimals, plus an on-chain `multiplier()` (shares per token) that Goral reads at purchase. |
| **Server** | `packages/server` (Node, Hono, viem) | Read API (packs, binder, feed, flip any card), the geo/age gate, the x402 rip endpoint and facilitator, the Claude Haiku agent, the CDP paymaster proxy, Basenames, the fork's Entropy keeper, deploy and e2e. |
| **Web** | `apps/web` (Vite, React 19, viem, @base-org/account) | Phone-first app: Packs, drag-to-tear Rip, Binder, Flip, Agent. Base Account on mainnet, a test wallet on the fork. |
| **MCP** | `packages/mcp` | The same reads for any agent, plus `goral_rip` over x402 from the agent's own wallet (opt-in). |
| **Core** | `packages/core` | Shared addresses, odds tables, the off-chain draw, the ERC-8021 Builder Code helpers, the ABI. |

## 2. Data flow: one rip

```
wallet ──approve(price, exact)──► USDC
wallet ──buyPack(series, to, userRandom) + Builder Code suffix, value = Entropy fee──► Goral
   Goral: read Chainlink price + B20 multiplier → unitsPerX = (price/cards) / (price per token)
          lock = unitsPerX × topMultiplier × cards  (refuse if the free reserve can't cover it: "sold out")
          take USDC, requestV2 on Entropy (fee from msg.value, or from Goral's sponsor fund when msg.value = 0)
   Entropy: emits Requested(provider, Goral, seq, userContribution)
provider keeper ──revealWithCallback(provider, seq, userContribution, revelation)──► Entropy
   Entropy: random = keccak(userContribution ‖ revelation ‖ 0); calls Goral._entropyCallback
   Goral: for each slot s: roll = keccak(random, s) mod 1e6 → rarity by the frozen weights;
          units = unitsPerX × multiplier[rarity]; mint the card; release the unused lock
web ──GET /api/pack/:id/cards──► server ──► the reveal animation
```

**Flip any card** (`GET /api/card/:id/verify`, the Flip tab, `goral_verify_card`): reads Entropy's Requested and
Revealed events for the pack, recomputes `random`, rolls the slot, walks the series' weights and compares the result
with the card on chain. It doesn't trust the server's own state: every input comes from Entropy's events and the
contract's frozen odds.

## 3. Money and solvency

- **Cards are always fully backed.** `committed[stock]` = every live card's units + every open pack's lock. Owner
  withdrawals can only take `balance − committed` (`withdrawFreeStock`) and USDC beyond `pendingUsdc`
  (`withdrawUsdc`). Tested: `test_attack_ownerCannotTakeBackedStockOrPendingUsdc`, `test_manyPacks_stayFullyBacked`.
- **The five-Grail lock.** A pack sells only if the free reserve covers every card in it drawing the top rarity. That
  makes the vault size, not hope, the limit on the top prize. A small mainnet vault therefore starts on the Starter
  odds (25× top) and the 1,000× Foil series opens only once the vault covers it.
- **Revenue and restock.** Pack USDC stays in the contract. The treasury withdraws it, buys stock on KyberSwap's best
  route (Aerodrome, Uniswap and others; `packages/server/src/kyber.ts`) and calls `restock`. Anyone can restock.
- **EV is published.** `expectedValueBps(series)` = Σ weight × multiplier / 1e6. Foil: 92.13%; Starter: 92.07%.
- **Stuck packs.** No reveal within `stuckAfter` (1 day): `refundStuck` returns the USDC and releases the lock.

## 4. Base integrations

| Integration | How | State |
|---|---|---|
| Builder Codes (ERC-8021) | Every transaction's calldata ends with the suffix (`withSuffix`), read back in the e2e | Built. The real code is **Setup required** (`BASE_BUILDER_CODE` from base.dev); the fork uses a labelled test code. |
| Base Account | `@base-org/account` provider, `wallet_sendCalls` batches (approve + buyPack in one confirmation) | Built (mainnet path). |
| Paymaster (ERC-7677, CDP) | `/api/paymaster` proxies only calls to USDC and Goral | **Setup required** (`CDP_API_KEY`). |
| x402 | `GET /x402/rip/:series?to=` sells a pack for USDC on Base; a local facilitator settles with EIP-3009; the agent and the MCP pay it | Built and run on the fork. |
| Basenames | The feed and binder show `.base.eth` names, checked both ways | Built. |
| Pyth Entropy | Randomness | Built. |
| Chainlink | Prices | Built. |

## 5. Failure modes

| Failure | What happens |
|---|---|
| Entropy never reveals | The pack stays "drawing"; after 24 h `refundStuck` returns the USDC. The web says so. |
| Chainlink feed stale (> 4 days) | `buyPack` reverts `StalePrice`; the web shows the error. No pack sells at a stale price. |
| Vault short of stock | `quote().canBuy` is false; the pack shows "Sold out: restocking"; `buyPack` reverts `SoldOut(free, needed)`. |
| Callback runs out of gas | Entropy records the failed callback; anyone can retry `revealWithCallback`. Gas limit 1,000,000 covers 5 mints (the e2e measures it). |
| Server down | Cards, redeem and sets are plain contract calls; any wallet or Basescan can call them. Flip any card can be redone with `packages/core/src/draw.ts`. |
| US or blocked-country visitor | 451 on every rip route, before the x402 terms. Reads stay open. |
| Anthropic key missing or rejected | The agent says "Setup required"; nothing else depends on it. |
| CDP key missing | The paymaster proxy says "Setup required"; wallets pay their own gas (or Goral's sponsor fund pays the Entropy fee). |

## 6. Scaling path

- **Reads:** the binder walks `ownerOf` over all card ids (fine for thousands). Next: an indexer (Ponder or a
  Postgres table fed by `CardMinted`/`Transfer`/`Redeemed`), behind the same API.
- **Keeper:** on mainnet Pyth's Fortuna reveals; the fork keeper exists only because Fortuna doesn't watch forks.
- **Server:** stateless apart from `data/` keys and the in-memory x402 log; scale horizontally behind Cloudflare
  (which also supplies `cf-ipcountry` for the geo gate); move the x402 log to Postgres.
- **Vault:** a restock bot that buys stock with pack revenue when `packsCovered` falls under a threshold, with
  KyberSwap's quote checked against Chainlink before sending.
- **More stocks:** 435 Coinbase tokenized stocks exist (registry, Nov 29 2026); KyberSwap routed 10 USDC into 116 of
  them that day (`docs/research/`). Adding a stock is `addStock` + `createSeries`.

## 7. Docker

`docker compose up -d --build` runs `chain` (base-anvil forking Base mainnet), `deploy` (one shot, idempotent) and
`server` (API + web + agent + x402 + keeper). The fork keeps chain id 8453 so USDC's EIP-3009 domain matches (x402);
all fork keys are generated for the fork and hold nothing on Base.
