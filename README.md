# Goral · rip a pack, pull real stock

Goral lets collectors give someone a sealed pack of stock-backed cards. On a **local fork of Base mainnet**, a $1 test-USDC Foil pack opens into five NFTs. Each holds an amount of Coinbase tokenized stock set by a Chainlink VRF draw. The recipient can check the draw, join a holder club or redeem the card for its stock units.

**Judge the working prototype** in the Meme and Community Economies track. The official receipt deadline is **December 12, 2026 at 23:59 UTC**. The public release checklist and recording walkthrough are in the submission packet. [Submission form](HACKATHON_SUBMISSION_FORM.md) · [Evidence copy](SUBMISSION.md) · [Film plan](docs/FILM-PLAN.md) · [X post drafts](docs/X-POSTS.md) · [Quest FAQ](https://www.base.org/stocksmaxxing)

*Goral* (גורל) is Hebrew for "lot" or "fate", as in drawing lots. It is also a small mountain goat, one of the four mascot options Nick is choosing from; until he picks, the mark is a lavender ג.

| | |
|---|---|
| ![Landing](docs/shots/14-landing-1440.jpg) | ![Packs](docs/shots/02-packs-375.jpg) ![Reveal](docs/shots/06-reveal-375.jpg) ![Gifts](docs/shots/11-santa-375.jpg) |

## Verify it yourself

Start a fresh fork using the commands below. Local IDs belong to that session. For a quick review without installing anything, the public baseline contains 28 passing fork checks with transaction hashes. [Public baseline receipts](https://raw.githubusercontent.com/nickthelegend/goral/fdf96097db21b4d4fd516f9c728b2fd9fad1c848/docs/proof/fork-e2e.json)

| Claim | What to open or run | What to check |
|---|---|---|
| This is a Base fork | `curl -fsS localhost:8780/api/health` | `network=fork`, a block number, Goral address and fork VRF fulfiller. [Execution record](docs/proof/submission-fork.json) |
| The $1 Foil pack publishes its odds | `curl -fsS localhost:8780/api/packs` | Read `evBps=9213`, each rarity’s weight, token address and reserve. [Contract](packages/contracts/src/GoralState.sol) |
| A friend can check a shared pull | Open a pack, visit `/share/<packId>`, then select **Verify draw** | The link opens that pack. Flip re-derives the card’s word, roll and rarity and checks the coordinator proof. [Verifier](packages/server/src/reads.ts) |
| A sealed gift reaches its recipient or refunds its giver | Read rows 24 and 30 | Recipient-only unlock and the full 60-day refund, with transaction hashes. [Gift receipts](docs/proof/submission-fork.json) |
| Holder clubs enforce their perk | Read row 23 | A holder joins, buys the holder series, sells the last card and loses eligibility. [Club receipts](docs/proof/submission-fork.json) |
| A collector can sell or redeem | Inspect rows 11–13, 27 and 29 | Check token transfers, minimum USDC received, intact card ownership and vault coverage. [Receipts](docs/proof/submission-fork.json) |
| Review mobile and desktop | `E2E_NO_AGENT=1 E2E_TOUR=1 sh scripts/e2e-session.sh` | The Chromium tour drives the UI at 375 and 1440 px. [Screenshots](docs/shots) · [Test results](TESTING.md) |

## Why it's different
- **The prize is real stock.** A card holds B20 stock units sized from the Chainlink price and the token's on-chain share
  `multiplier()` at purchase. `redeem` sends them to you; `sellCard` burns the card and swaps its stock to USDC through
  KyberSwap in the same transaction, paying at least the minimum you were quoted.
- **Nobody can swap the dice.** Randomness comes from Chainlink's `VRFCoordinatorV2_5` on Base
  ([`0xd5D5…F634`](https://base.blockscout.com/address/0xd5D517aBE5cF79B7e95eC98dB0f0277788aFF634)), fixed as an immutable in
  the contract. The coordinator verifies a VRF proof before Goral sees a number. **Flip** re-checks that proof from public
  data with the same math as `VRF.sol`, then the word, the roll and the rarity.
- **The odds can't move.** Each series stores its weights and multipliers under an `oddsHash` with no setter. EV is
  published on chain: Foil **92.13%** per card. On average you get back less than you pay, and the app says so.
- **Provably backed.** A pack sells only while the vault can pay **every card in it at the top rarity**. The owner can
  only withdraw stock no card is owed.
- **Gifts that refund cleanly.** A sealed pack for a Basename, locked until a date; only they can rip it. Never ripped?
  60 days after unlocking the giver reclaims every cent. Cards can be sent time-locked too.
- **Secret Santa.** Everyone in a circle chips in one sealed pack; VRF deals one cycle (Sattolo's shuffle), so nobody
  gets their own. Fewer than three join: everyone is refunded.
- **Holder clubs with a real perk.** A holders' club admits only wallets holding a card of its stock, checked on chain
  (`cardsOfStock`). Holding also unlocks **holders-only packs** with a better published EV (97.05%). Sell your last card
  and anyone can drop you; the perk closes.
- **Memes and community.** Every pull is a post with on-chain reactions, a 1200×630 meme card for X, Farcaster and the
  Base App (mini-app embed), leaderboards, and shared club binders.
- **It feels like opening a pack.** Drag the tear strip and the top of the pack tears off; the foil shimmers while
  Chainlink VRF draws; the screen flashes in the colour of the best rarity the VRF word produced; each card lands face
  down with its VRF request id and random word on the back, turns over, and the proof is re-checked live under it.
  Cards tick green or red when a new Chainlink round moves their value. Selling is a slide that shows the minimum the
  contract enforces; gifts wrap themselves in paper and ribbon and unwrap when ripped; every pull becomes a meme card
  (flex, meme or receipt layout, your own line) drawn from its on-chain record. All of it respects reduced motion.
- **Agents.** A Claude Haiku guide with every tool call shown, which only ever prepares a Rip, Sell or Gift for your
  wallet; an MCP server; and x402 rips, where an agent with only USDC buys a pack in one HTTP call.

## Collector features

- **Trade up** from the Binder. Burn five cards of the same rarity, from any combination of stocks. Each input owns 200,000 of one million rolls. Chainlink VRF selects its stock and series, and the result is exactly one tier higher. Flip shows the five original IDs, their roll ranges and the winning input.
- **Card market** sells the intact NFT for an exact USDC asking price. List from a card’s sheet, cancel from the market, or buy with a second wallet. The lowest active ask for each rarity appears above listings. Instant sell remains available for holders who want to swap the underlying stock.
- **First Edition** runs for seven days from deployment with 100 packs. The landing and pack shelf show the remaining supply and countdown. Gifts and direct purchases draw from the same cap.
- **Profile** shows three soulbound ERC-5192 badges. First Card, Full Hand and Rare Company are claimable after acquiring one card, five cards, or a Rare-or-higher card respectively. Open a public showcase at `#profile/<wallet>`.

## Look
Goral runs on Seter's night system: aubergine-black surfaces, one lavender accent, white pill buttons, Urbanist + Space
Mono, and an aubergine hero with one italic word. Gold appears only for an Epic-or-better pull and a verified VRF proof.
The art is glossy purple crystal, generated with ChatGPT ([docs/ART.md](docs/ART.md), [CREDITS](assets/CREDITS.md)). The
hero's crystal objects drift with the pointer and the scroll, lavender light leaks through the pack as you tear it, and
the foil shimmers while VRF draws (Motion). All of it stays still under `prefers-reduced-motion`. On phones the floating
tab bar is icons only, each with an accessible name.

## How it works
1. **Packs:** NVIDIA, Tesla, SpaceX and Apple foil packs, plus NVIDIA and Tesla Holders packs. Each shows the live
   Chainlink price and its last 60 rounds, the odds, the EV, and how many packs the vault covers.
2. **Rip:** drag the tear strip. That is the buy: an exact USDC approve, then `buyPack`, carrying the Builder Code. Goral
   asks Chainlink VRF for a word (its subscription pays, so you need only USDC). After 3 confirmations the coordinator
   verifies the proof and calls Goral, which mints the cards.
3. **Binder:** cards valued at the live Chainlink price; sector sets add 10–15% more stock; sell, gift, burn or flip.
4. **Gifts:** the inbox, sealed and time-locked sends to a Basename, Secret Santa circles.
5. **Clubs and community:** shared binders, holder gates, reactions, leaderboards, share cards.
6. **Flip:** any card's draw, redone from public data.

Odds per card (Foil, $1 for 5 cards):

| Rarity | Common | Uncommon | Rare | Super Rare | Epic | Legendary | Mythic | **Grail** |
|---|---|---|---|---|---|---|---|---|
| Chance | 71.3% | 20% | 6% | 1.6% | 1 in 100 | 1 in 1,000 | 1 in 5,000 | **1 in 50,000** |
| Multiplier | 0.5× | 1× | 2× | 5× | 10× | 25× | 100× | **1,000×** |

## Deployments
**Public Base Sepolia deployment: BLOCKED.** All four configured stock addresses and all four feed addresses returned empty bytecode on chain 84532. The documented deployer held zero test ETH. Nick needs to provide issuer-confirmed test stock inventory and feed addresses plus a designated test-funded signer and VRF funding. Hosted setup and entrant-owned items are in the handoff. [RPC snapshot](docs/proof/base-sepolia.json) · [Nick’s inputs](docs/NICK.md)

| Contract | Base mainnet | Base mainnet fork (e2e) |
|---|---|---|
| Goral | **BLOCKED:** needs 60 USDC + 0.0035 ETH (≈ $65.70) on the deployer, a Base Builder Code and Nick's go ([budget and command](docs/MAINNET.md)) | see [docs/proof/fork-e2e.json](docs/proof/fork-e2e.json) |
| GoralCircles, GoralSocial, GoralRenderer, GoralBadges, GoralMarket | **BLOCKED** with Goral (one deploy command makes all six) | deployed with Goral by `packages/server/scripts/deploy.ts` |

What Goral uses on Base mainnet, each checked on chain:

| What | Address | Source |
|---|---|---|
| Chainlink VRFCoordinatorV2_5 | [0xd5D5…F634](https://base.blockscout.com/address/0xd5D517aBE5cF79B7e95eC98dB0f0277788aFF634) | [docs.chain.link/vrf/v2-5/supported-networks](https://docs.chain.link/vrf/v2-5/supported-networks) (BASE Mainnet) |
| VRF key hash, 2 gwei lane (mainnet) | `0x00b81b5a830cb0a4009fbd8904de511e28631e62ce5ad231373d3cdad373ccab` | same; `s_provingKeys` = (true, 2 gwei) |
| VRF key hash, 30 gwei lane | `0xdc2f87677b01473c763cb0aee938ed3341512f6057324a584e5944e786144d70` | same |
| USDC (Circle) | [0x8335…2913](https://base.blockscout.com/address/0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913) | |
| NVDAc / Chainlink "Coinbase NVDA (24/7)" | [0xb200…108C](https://base.blockscout.com/address/0xb20000000000000000000078ee7ce2fE4908108C) / [0x48D9…f944](https://base.blockscout.com/address/0x48D9731AF6cc55b879FE76a4Bd1A6c2C0bDaf944) | [Chainlink feeds, network=base](https://docs.chain.link/data-feeds/price-feeds/addresses?network=base) |
| TSLAc / Chainlink "Coinbase TSLA (24/7)" | [0xb200…0cD0](https://base.blockscout.com/address/0xb2000000000000000000001e800a7f5189430cD0) / [0xa5Cc…5e96](https://base.blockscout.com/address/0xa5Ccd0315346b9A8A1D0AFEcD7Cc4e820e405e96) | same |
| SPCXc / Chainlink "Coinbase SPCX" | [0xb200…CBd5](https://base.blockscout.com/address/0xb2000000000000000000007b9fcbd005511aCBd5) / [0x6A63…Fa68](https://base.blockscout.com/address/0x6A634B235903C4ad6376892180d6fF8612e3Fa68) | same |
| AAPLc / Chainlink "Coinbase AAPL" | [0xb200…d1fb](https://base.blockscout.com/address/0xb200000000000000000000C2e324d24d7eEcd1fb) / [0x787f…F988](https://base.blockscout.com/address/0x787f13dEa48Db0897CbCDD985de77809D837F988) | same |
| KyberSwap aggregator router (restock, instant sell) | [0x6131…37b5](https://base.blockscout.com/address/0x6131B5fae19EA4f9D964eAc0408E4408b66337b5) | |

The 13 Chainlink equity feeds configured for Goral are listed in `packages/core/src/config.ts` and read live on the landing page.
A series can price from any of them; the 24/5 ones hold their last price outside US market hours, so a stale feed (over 4
days) pauses sales rather than guessing.

**Why not Pyth Entropy any more?** v1 used it. Chainlink VRF does the same job with a proof the coordinator checks on chain,
and with one randomness source there is nothing to choose between, so Entropy added nothing and was removed.

## Base and the Stocks Maxxing partners
| | How | State |
|---|---|---|
| Builder Codes (ERC-8021) | suffix on every write, read back from calldata in the e2e | built; the real code is **Setup required** (`BASE_BUILDER_CODE`) |
| Base Account | `@base-org/account`, `wallet_sendCalls` batches | built (mainnet path) |
| Paymaster (ERC-7677, CDP) | `/api/paymaster` sponsors only Goral, Circles, Social and USDC calls | built; **Setup required** (`CDP_API_KEY`) |
| Base App / Farcaster mini app | `fc:miniapp` embeds on every share page, `/.well-known/farcaster.json`, `sdk.actions.ready()`, `composeCast` | built; account association **Setup required** (`FARCASTER_ACCOUNT_ASSOCIATION`) |
| x402 | `GET /x402/rip/:series?to=`; local facilitator, EIP-3009 | built, run on the fork |
| Basenames | names everywhere; gifts and cards to `name.base.eth` (forward-resolved, checked) | built |
| Coinbase Tokenized Stocks API | the live registry behind the stock list | live, no key |
| **BaseStonk** (partner, all tracks) | each stock's community coins on every pack and club page; "launch your club's coin" | live, no key |
| **Bankr**, **o1 Exchange** (partners) | agent / launch APIs need keys | **Setup required** (`BANKR_API_KEY`, `O1_API_KEY`) |
| Stonks Exchange, Feel.cash, Clanker, Hydropump, Sento | their prizes need a real token launched on their launchpads with mainnet volume | not integrated: a business decision for Nick |

## Run it

Use Node 22.12+ with the pinned pnpm version, Git submodules, Base Foundry (`base-forge` and `base-anvil` in `~/.foundry/bin`), `cast` on PATH and Chromium for Playwright. The contract suite reads Base archive state at block 63,731,900. The session below creates a local fork, builds the web app, runs the browser tour and API suite, and stops its processes.

```sh
git submodule update --init packages/contracts/lib/forge-std packages/contracts/lib/openzeppelin-contracts
pnpm install --frozen-lockfile
pnpm exec playwright-core install chromium
pnpm test && pnpm typecheck
pnpm test:contracts
E2E_NO_AGENT=1 E2E_TOUR=1 sh scripts/e2e-session.sh
```

For the interactive demo, follow the two-terminal instructions in the recording brief. The cost-free run stores its receipts and screenshots in `test-results/no-agent/`. It checks chat's Setup required state. The earlier full run includes a credentialed model response. [Film brief](docs/FILM-BRIEF.md) · [Test results](TESTING.md) · [AI usage](AI_USAGE.md)

## Layout
`packages/contracts` (Goral, GoralCircles, GoralSocial, GoralRenderer) · `packages/core` (config, odds, VRF math) ·
`packages/server` (API, indexer, VRF keeper, agent, x402, share cards, partners, deploy, e2e) · `packages/mcp` ·
`apps/web` · `assets` ([CREDITS](assets/CREDITS.md), [ART](docs/ART.md)) · `docs` · `film`

## Legal
18+ only. Not for US persons, nor anywhere paid random packs are restricted ([docs/LEGAL.md](docs/LEGAL.md)). Cards hold
Coinbase tokenized stock: economic exposure only, no shareholder rights. Not affiliated with or endorsed by Coinbase, Base,
Chainlink, BaseStonk or any company whose stock appears; logos only identify the stock.

## License
MIT © 2026 Nivesh Gajengi
