# Goral · Base Stocks Maxxing Season

**Track:** Meme and Community Economies. **Receipt deadline:** December 12, 2026 at 23:59 UTC. The organizer requires a public X demo post mentioning @buildonbase and a form received during the Quest. [Quest FAQ](https://www.base.org/stocksmaxxing) · [Official Rules §§2, 5](https://www.base.org/stocksmaxxing/rules)

## Application copy

Copy the middle column. **Entrant input** means the representative fills that field privately. The live application has a product/demo field. Use the tagged X demo post there and also in any dedicated X field Base adds. [Official application](https://docs.google.com/forms/d/e/1FAIpQLSeS8uKavZzuH9-vB6bq3oaOsnxTDsrcLtekLBipzW-9x2A3HQ/viewform)

| Field | Paste or select | Evidence |
|---|---|---|
| Project name | Goral | [Project](README.md) |
| Record email / Full name / Email address / X Handle | Entrant input. Use the representative’s own identity and monitored contact details. | [Team and eligibility](docs/NICK.md) |
| Describe your project in 1–2 sentences | Goral lets you give a friend a sealed pack of stock-backed collectible cards. In the Base mainnet fork demo, a $1 test-USDC Foil pack reveals five cards drawn by Chainlink VRF, and the recipient can verify the draw, join a holder club or redeem a card for its tokenized stock. | [Pack, gift and club receipts](docs/proof/submission-fork.json) |
| Current stage | Prototype | [How to run it](README.md#run-it) |
| Does your project have a token? | No | Goral issues collectible NFTs. Pack payments use USDC. [Contracts](packages/contracts/src) |
| Entry type | Build New | [First project commit, November 29](https://github.com/nickthelegend/goral/commit/476fa06) |
| Intended Base track | Meme and Community Economies | [Track description](https://www.base.org/stocksmaxxing) |
| Launch partners you want to consider | Base Stonk | The app reads the public stock-paired community coin directory. [Integration](packages/server/src/partners.ts) |
| What support is most valuable? | Feedback from Base Stonk and eligible collectors on the sealed-gift and holder-club flows, plus guidance on issuer-supported stock inventory for Base testnet. | [Testnet inventory check](docs/proof/base-sepolia.json) |
| Product or demo URL | Entrant input. Paste the public X post containing the Loom demo and @buildonbase. | [Recording brief](docs/FILM-BRIEF.md) |
| Why should we select you? | A judge can follow the same collectible from a sealed gift through its random draw to the underlying stock. Our fork receipts show the giver receiving a full refund on an expired pack and a club member losing the holder perk after selling their last qualifying card. | [Rows 23, 24 and 30](docs/proof/submission-fork.json) |
| May Base collect/store/share details with selected partners? | Entrant chooses Yes or No. | [Application](https://docs.google.com/forms/d/e/1FAIpQLSeS8uKavZzuH9-vB6bq3oaOsnxTDsrcLtekLBipzW-9x2A3HQ/viewform) |
| Rules read and terms accepted | Entrant reviews and answers personally, including the older date in the form and the ban on enabling US-user trading. | [Rules](https://www.base.org/stocksmaxxing/rules) · [Trading scope](docs/LEGAL.md) |

## Additional fields for final intake

**Tagline:** Give a friend a sealed stock pack. Let them verify every card. [Gift and proof walkthrough](README.md#verify-it-yourself)

**How it’s made:** Solidity contracts hold the B20 inventory, publish each series’ draw weights and reserve enough stock for the largest possible payout. A TypeScript service indexes pack events, reads Chainlink equity feeds and independently checks the randomness behind each card. On the local fork a keeper supplies valid proofs to Chainlink’s coordinator using a fork-registered proving key. The React app takes a collector from the sealed gift to a binder, a shareable pack receipt and the individual card proof. [Contracts](packages/contracts/src) · [Keeper](packages/server/src/keeper.ts) · [Proof and inventory reads](packages/server/src/reads.ts) · [Shared pack view](apps/web/src/feed.tsx)

**Built during the Quest:** The repository starts on November 29. The team built the stock pack, custody and draw contracts, gift and club flows, NFT market, trade-ups, indexer, share cards and collector interface. Basenames, x402 and paymaster components adapt earlier Orak Base work. The landing structure adapts Kuroko, with Goral’s own crystal art. Dependencies include OpenZeppelin, forge-std, viem, Hono, the x402 SDKs, React and sharp. [First commit](https://github.com/nickthelegend/goral/commit/476fa06) · [Source layout](README.md#layout) · [Credits](assets/CREDITS.md) · [AI use](AI_USAGE.md) · [MIT license](LICENSE)

**Links:** Public source and a 28-check baseline are accessible today. The local review packet includes the collector release and its later receipts. Supply the current hosted demo or public revision if available. Nick supplies the Loom, tagged X URL and dated progress links. [Public source](https://github.com/nickthelegend/goral) · [Public baseline JSON](https://raw.githubusercontent.com/nickthelegend/goral/fdf96097db21b4d4fd516f9c728b2fd9fad1c848/docs/proof/fork-e2e.json) · [Local test record](TESTING.md)

**Addresses:** Local Base mainnet fork, chain ID 8453. Goral `0xF239C1A7571FD5837EA994D9545ED756Cc02A4aD`, Circles `0xdFBa5a610a6A3828Bdf68bE0ebF9D8058d140Bc2`, Social `0xe9e15091BE1A2AAbcCC52370978461f0aB5B578f`. Renderer `0xcbBba8FADc1f58D56978a96ffC350B8e653Bf43D`, Market `0xCc5e3acc83f859a79A9C7E01aAE79C5FC8749597`, Badges `0xa1229e78D63A29bD8CCe266218a8DD52f8412F5e`. A fresh run publishes its own six addresses at `/api/health`. For a **public** deployment-address field use “N/A — local fork prototype.” Sepolia rollout depends on test stock inventory and feeds. [Fork receipts](docs/proof/submission-fork.json) · [Public dependency check](docs/proof/base-sepolia.json)

**Traction and building in public:** The attached transactions show product execution with local test wallets. Public usage and community growth are reported only from independent public receipts and dated X posts the entrant can supply. [Test scope](TESTING.md) · [Entrant handoff](docs/NICK.md)

**Trading scope:** The hosted app requires an edge-supplied country and buyer attestation on its sale paths. The fork uses test balances. A public rollout requires jurisdiction and issuer-policy review of both the interface and permissionless contracts. A card’s claim is on the stock units held by Goral and confers no shareholder voting rights. [Access policy](docs/LEGAL.md) · [Coinbase stock integration reference](https://docs.base.org/build-on-base/integrate-defi/list-tokenized-stocks)
