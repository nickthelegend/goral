# Goral · rip a pack, pull real stock

**Stock packs on Base.** You rip a foil pack for $1 of USDC. Pyth Entropy draws every card on chain, against odds frozen
when the series was created. Each card is an NFT **backed 1:1 by real Coinbase tokenized stock** (NVDAc, TSLAc, SPCXc,
AAPLc). Rarity is simply how much stock is inside. Hold the card, trade it, or burn it and the stock is yours.

*Goral* (גורל) is Hebrew for "lot" or "fate", as in drawing lots, and it is also a small mountain goat (our mascot).

| | |
|---|---|
| ![Packs](docs/shots/11-packs-1440.jpg) | ![Rip](docs/shots/03-tear-375.jpg) ![Reveal](docs/shots/05-reveal-375.jpg) |

**Video:** the 1:42 demo film is built ([film/](film), judged in [docs/FILM-JUDGE.md](docs/FILM-JUDGE.md)): story first, then the real app on a Base mainnet fork. _Link goes here once it is posted on X tagging @buildonbase._

## Why it's different
- **The prize is real stock, not cardboard.** A card holds B20 stock units, sized from the Chainlink price and the token's
  on-chain share `multiplier()` at purchase. Burn it with `redeem` and those units move to you.
- **The odds can't move.** Each series stores its weights and multipliers with an `oddsHash`, and there is no setter.
  The expected value is published on chain: Foil **92.13%** per card. The app, the agent and [LEGAL.md](docs/LEGAL.md)
  all say plainly that you get back less than you pay on average.
- **Provably backed.** A pack sells only while the vault holds enough stock for **every card in it to be the top
  rarity**. The owner can only withdraw what no card is owed.
- **Provably fair.** The Flip tab re-derives any card from Pyth Entropy's own `Requested` and `Revealed` events:
  1. random = keccak(user ‖ provider ‖ 0);
  2. roll = keccak(random, slot) mod 1,000,000;
  3. the roll walks the frozen weights.
- **Agents welcome.** A Claude Haiku guide with every tool call shown; an MCP server; and x402 rips, where an agent with
  only USDC pays one HTTP call and gets a pack.

## How it works
1. **Packs:** NVIDIA, Tesla, SpaceX and Apple foil packs, with the live Chainlink price, the odds, the EV, and how many
   packs the vault covers.
2. **Rip:** drag along the tear strip. That is the buy: an exact USDC approve plus `buyPack`, with the Builder Code
   suffix. Pyth Entropy reveals, the callback mints the cards, and they come out one by one.
3. **Binder:** cards valued at the live price; sector sets (Musk-verse, Silicon Valley, Full Binder) add 10–15% more
   stock to each card; burn for the stock.
4. **Flip:** any card's draw, redone from public data.
5. **Agent:** asks before you rip. "What are the odds of a Grail?" calls `list_packs` and `pack_odds`, and a request to
   rip puts a Rip button in the chat.

Odds per card (Foil series, $1 for 5 cards):

| Rarity | Common | Uncommon | Rare | Super Rare | Epic | Legendary | Mythic | **Grail** |
|---|---|---|---|---|---|---|---|---|
| Chance | 71.3% | 20% | 6% | 1.6% | 1 in 100 | 1 in 1,000 | 1 in 5,000 | **1 in 50,000** |
| Multiplier | 0.5× | 1× | 2× | 5× | 10× | 25× | 100× | **1,000×** |

## Deployments
| Contract | Base mainnet | Fork (rehearsal) |
|---|---|---|
| Goral (Base mainnet) | **Not deployed yet.** Waits for Nick's funds and go ([docs/MAINNET.md](docs/MAINNET.md)) | `0x400533cB52d9dA46C9ad6ee4b7C2A52ac5ca3486` on a base-anvil fork ([proof](docs/proof/fork-e2e.json)) |

Contracts Goral calls, all on Base mainnet:

| What | Address |
|---|---|
| USDC (Circle) | [0x8335…2913](https://basescan.org/address/0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913) |
| Pyth Entropy v2 | [0x6E7D…81Bb](https://basescan.org/address/0x6E7D74FA7d5c90FEF9F0512987605a6d546181Bb); default provider [0x52De…6506](https://basescan.org/address/0x52DeaA1c84233F7bb8C8A45baeDE41091c616506) |
| NVDAc / Chainlink NVDA | [0xb200…108C](https://basescan.org/address/0xb20000000000000000000078ee7ce2fE4908108C) / [0x0468…8513](https://basescan.org/address/0x04689a41629776563E6822F76f2e57D148d28513) |
| TSLAc / Chainlink TSLA | [0xb200…0cD0](https://basescan.org/address/0xb2000000000000000000001e800a7f5189430cD0) / [0xFaf8…DCb4](https://basescan.org/address/0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4) |
| SPCXc / Chainlink SPCX | [0xb200…CBd5](https://basescan.org/address/0xb2000000000000000000007b9fcbd005511aCBd5) / [0x6A63…Fa68](https://basescan.org/address/0x6A634B235903C4ad6376892180d6fF8612e3Fa68) |
| AAPLc / Chainlink AAPL | [0xb200…d1fb](https://basescan.org/address/0xb200000000000000000000C2e324d24d7eEcd1fb) / [0x787f…F988](https://basescan.org/address/0x787f13dEa48Db0897CbCDD985de77809D837F988) |
| KyberSwap router (vault restock) | [0x6131…37b5](https://basescan.org/address/0x6131B5fae19EA4f9D964eAc0408E4408b66337b5) |

The stock universe: Coinbase's registry (api.coinbase.com/v1/tokenized-stocks) lists **435** tokenized stocks on Nov 29
2026. KyberSwap routed a 10 USDC buy into **116** of them that day; 20 lookups errored. Data is in
[docs/research](docs/research).

## Base, done properly
| | How | State |
|---|---|---|
| Builder Codes (ERC-8021) | the suffix on every rip, approve, redeem and claim; read back from calldata in the e2e | built; the real code is **Setup required** (`BASE_BUILDER_CODE`) |
| Base Account | `@base-org/account`, `wallet_sendCalls`: approve + buyPack in one confirmation | built (mainnet path) |
| Paymaster (ERC-7677, CDP) | `/api/paymaster` sponsors only USDC and Goral calls | built; **Setup required** (`CDP_API_KEY`) |
| x402 | `GET /x402/rip/:series?to=` sells a pack for USDC; local facilitator, EIP-3009 settlement | built, run on the fork |
| Basenames | names in the pull feed and the binder, checked both ways | built |
| Chainlink, Pyth Entropy, Coinbase B20 stocks, KyberSwap / Aerodrome | prices, randomness, the prize, restock | built |

## Tests
**59 / 59** on Nov 29 2026, every chain test on a fork of Base mainnet. See [TESTING.md](TESTING.md).

| Suite | Pass |
|---|---|
| Contracts (base-forge, Base fork) | 22 / 22 |
| Core | 4 / 4 |
| Server units | 7 / 7 |
| Fork end to end (server, keeper, x402, MCP, Claude Haiku, Chainlink history) | 18 / 18 |
| UI tour, phone + desktop | 8 / 8 |

## Run it
```bash
pnpm install
cd packages/contracts && ~/.foundry/bin/base-forge build && cd ../.. && pnpm abi
scripts/fork-up.sh                       # base-anvil fork on :8783 + deploy (takes the machine's chain lock)
cd packages/server && GORAL_RPC=http://127.0.0.1:8783 npx tsx src/main.ts   # API + web + keeper on :8780
cd apps/web && npx vite build            # the web app the server serves
scripts/fork-down.sh                     # stop the fork, release the lock
```
Or the whole stack in Docker: `docker compose up -d --build` ([docs/SYSTEM-DESIGN.md](docs/SYSTEM-DESIGN.md)).

MCP: `GORAL_URL=http://127.0.0.1:8780 npx tsx packages/mcp/src/main.ts`. Its tools are `goral_packs`, `goral_odds`,
`goral_binder`, `goral_verify_card`, `goral_recent_pulls`, and `goral_rip` (x402, opt-in, with a daily cap).

## Layout
`packages/contracts` (Goral.sol, Foundry) · `packages/core` · `packages/server` (API, agent, x402, keeper, deploy, e2e)
· `packages/mcp` · `apps/web` · `assets` (ChatGPT-generated art, [CREDITS](assets/CREDITS.md)) · `docs`

## Legal
18+ only. Not for US persons, nor anywhere paid random packs are restricted ([docs/LEGAL.md](docs/LEGAL.md)).

Cards hold Coinbase tokenized stock, which gives economic exposure only, with no shareholder rights. Goral is not
affiliated with or endorsed by Coinbase, Base, Pyth or any company whose stock appears; logos only identify the stock.

## License
MIT © 2026 Nivesh Gajengi
