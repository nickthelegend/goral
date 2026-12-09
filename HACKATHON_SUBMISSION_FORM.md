# Goral · Base Stocks Maxxing submission form

| | |
|---|---|
| Event | Base Stocks Maxxing Season ([Quest](https://www.base.org/stocksmaxxing) · [Official Rules](https://www.base.org/stocksmaxxing/rules)) |
| Deadline | **December 12, 2026, 23:59 UTC** (December 13, 05:29 IST). The application form still shows the older December 5 date; the Quest FAQ and Rules §2 set December 12 |
| Track | **Meme and Community Economies** (one submission per team per track; a project wins in one track only) |
| Entrant | Nick's second team (Clashy Base targets the same track under another team). The representative confirms the roster privately; see [docs/NICK.md](docs/NICK.md) |
| Required before the form | A public Loom demo posted on X from the entrant's account, tagging **@buildonbase** |
| Evidence pack | [README proof table](README.md#verify-it-yourself) · [TESTING.md](TESTING.md) · [fork receipts](docs/proof/submission-fork.json) · [AI use](AI_USAGE.md) · MIT [LICENSE](LICENSE) |

## Paste-ready answers

| Field | Answer |
|---|---|
| Project name | Goral |
| One line | Give a friend a sealed pack of stock cards: Chainlink VRF picks each card's rarity, and every card holds real tokenized stock they can sell or redeem. |
| Describe your project (1–2 sentences) | Goral is a stock gacha on Base: a $1 USDC pack reveals five collectible cards drawn by Chainlink VRF, and each card holds real Coinbase tokenized stock (NVDAc, TSLAc, SPCXc, AAPLc) that its owner can sell for USDC in one tap or burn to receive. Packs can be gifted sealed and time-locked to a Basename, pooled into a VRF-dealt Secret Santa, traded on a card market, fused in trade-ups, and shared as meme cards. |
| Current stage | Prototype, proven end to end on a Base mainnet fork (mainnet deploy is priced and scripted; it waits for funds) |
| Token | No. Goral issues collectible NFTs; payments are USDC |
| Entry type | Build New (first commit November 29, 2026) |
| Track | Meme and Community Economies |
| Partners to consider | Base Stonk (Goral reads its stock-paired community coins live) |
| Product / demo URL | The tagged X post with the Loom demo (entrant pastes it) |
| Source | https://github.com/nickthelegend/goral |
| Why select us | Every claim is checkable: a judge can follow one card from a sealed gift, through its VRF proof re-derived in the browser, to the stock it holds and the USDC it sells for. The fork receipts show an expired gift refunded in full and a club member losing a holder perk after selling. |
| Support wanted | Issuer-supported B20 inventory on Base Sepolia, and feedback from Base Stonk and collectors on gifting and holder clubs |

## What was built during the Quest
Everything in this repository: the pack, custody, trade-up, drop and market contracts with their Foundry suite; the indexer, VRF keeper, sell routing, share cards, agent, MCP and x402 endpoints; and the web app. Basenames, x402 and paymaster pieces adapt earlier Orak Base code; the landing structure adapts Kuroko; the art was generated with ChatGPT ([credits](assets/CREDITS.md)).

## Checklist (entrant)
- [ ] Record the demo from the current build ([film plan](docs/FILM-PLAN.md)), upload it to Loom (public).
- [ ] Post it on X tagging @buildonbase ([post drafts](docs/X-POSTS.md)); keep posting progress through December 12.
- [ ] Decide the team and roster for this track (Clashy Base is on the same track).
- [ ] Fill the application with the answers above, choose partner sharing, accept the rules, submit and save the confirmation.
- [ ] Optional, needs funds: mainnet deploy per [docs/MAINNET.md](docs/MAINNET.md) so real wallets can count as traction.

## BLOCKED on Nick
| Item | Needs |
|---|---|
| Public demo post | The Loom link and the X post URL from the entrant's account |
| Mainnet deployment | 60 USDC + 0.0035 ETH on the deployer, a Base Builder Code and Nick's go |
| Base Sepolia deployment | Issuer-confirmed test stock and feed addresses, test inventory, a test-funded signer ([snapshot](docs/proof/base-sepolia.json)) |
| Hosted extras | `BASE_BUILDER_CODE`, `CDP_API_KEY`, `FARCASTER_ACCOUNT_ASSOCIATION` |
| Entrant identity and eligibility | Name, email, X handle, age, residence and token-history confirmations, in the form only |
