# Base Stocks Maxxing: submission answers for Goral

Deadline: **Dec 12 2026, 23:59 UTC** (Quest Page FAQ and Official Rules §2; the "Dec 5" on the application form is stale).

**Track: Meme & Community Economies.** Nick decided on Nov 29 to enter Goral as well as Clashy Base, so Goral must be
submitted by a **different team** from Clashy Base: Rules §5, "each Entrant or Team may submit one (1) Submission per
Track". Which team, and the risk of one person sitting on both teams, are in [docs/NICK.md](docs/NICK.md).

Fields marked **NICK** need his input. Bracketed parts get filled after mainnet.

| Field | Answer |
|---|---|
| Project name | Goral |
| Team name | **NICK** (a team other than Clashy Base's) |
| Team Representative: full name / email / X handle | **NICK** (Rules §4: "Each Team must name one member as its representative") |
| Team members (up to five, each an eligible Entrant 18+) | **NICK** |
| Describe your project in 1-2 sentences | Goral sells foil stock packs on Base: rip one for $1 of USDC, Chainlink VRF draws the cards, and every card is an NFT backed 1:1 by real Coinbase tokenized stock (NVDAc, TSLAc, SPCXc, AAPLc) valued by Chainlink's price feeds. Sell any card for USDC in one tap, gift packs sealed and time-locked to a Basename, run a Secret Santa, and collect with holder clubs, all with frozen odds anyone can re-derive. |
| Current stage | Prototype on a Base mainnet fork. [Live on Base mainnet once funded] |
| Does your project have a token? | No |
| Entry type | Build New |
| Intended Base track | Meme and Community Economies |
| Launch partners | BaseStonk (live: each stock's community coins on every pack and club page, from its public API); Bankr (Setup required: API key) |
| Product or demo URL | **NICK**: [hosted URL], https://github.com/nickthelegend/goral |
| X post with the demo video (tags @buildonbase) | **NICK**: [link] |
| Track(s) | Meme and Community Economies only (one project, one track) |

## What was built during the Quest Period (Nov 5 – Dec 12 2026)
Everything. The repository's first commit is Nov 29 2026.
- **Contracts:** Goral (packs, vault, Chainlink VRF v2.5, gifts, instant sell, holder perks), GoralCircles (Secret
  Santa), GoralSocial (clubs and reactions) and GoralRenderer, with 32 Base-fork tests. Every VRF fulfillment in the
  tests goes through Chainlink's real coordinator with a real proof.
- **Server:** an event indexer, the fork VRF keeper, sell quotes, share cards and mini-app meta, partners (BaseStonk and
  the Coinbase registry), x402, the agent, the geo gate, the paymaster, deploy, a 28-step fork e2e.
- **MCP server and web app**, on Kuroko's landing system with Goral's own art.
- **Art:** generated with ChatGPT for this project ([assets/CREDITS.md](assets/CREDITS.md)).

The Basenames resolver, the x402 wiring and the paymaster proxy are adapted from the same team's Orak Base code, also
written during this Quest Period; the landing system is reused from the team's Kuroko (NEAR) front end. Open-source
parts are used under their licenses:
- OpenZeppelin Contracts 5.4 (MIT);
- forge-std;
- viem and @noble/curves;
- the x402 packages;
- Hono;
- React;
- @base-org/account and @farcaster/miniapp-sdk;
- sharp.

## Why it fits the track
Base's own ideas for Meme & Community Economies include "Giftable stock collectibles" and "Holder clubs with real
perks". Goral builds both, to the "Show us" lines in Base's ideas article:
- **Giftable stock collectibles:** create (buy a sealed pack), send (to a Basename, time-locked), claim (the recipient
  rips it). An ineligible claim is refused, and an expired one refunds the giver cleanly: every cent comes back 60 days
  after unlock (fork e2e step 28, `test_giftPack_expiredRefundsTheGiverCleanly`).
- **Stockholder clubs:** join by proving a holding (a Goral card of the stock, checked on chain), use a benefit
  (holders-only packs with a better published EV, 97.05% against 92.13%), and lose eligibility after selling: anyone
  can drop you and the perk closes (e2e step 23, `test_holderClub_joinProvePerkThenLoseAfterSelling`). The proof shows a
  holding of one stock, not the whole wallet, and gives no voting rights.
- **Memes and community:** every pull is a post with on-chain reactions, a 1200×630 meme card for X, Farcaster and the
  Base App, leaderboards, shared club binders, and Secret Santa circles.

## Why it should win
- **Nobody can swap the dice:** Chainlink VRF v2.5. The coordinator is immutable in the contract and checks a proof on
  chain, and Flip re-checks that proof from public data.
- **Honest by construction:**
  - odds frozen under an on-chain hash;
  - EV published (92.13% per card);
  - a pack sells only while the vault can pay a top-rarity card in every slot;
  - the owner can't touch stock that backs a card.
- **Real exits:** burn for the stock, or sell for USDC through KyberSwap in one transaction at an enforced minimum.
- **Agent-ready:** a Claude Haiku guide with visible tool calls; an MCP server (9 tools); x402 rips for agents holding
  only USDC.
- **Base done properly:** Builder Codes, Base Account batches, a paymaster proxy, x402, Basenames, a mini-app manifest,
  and Chainlink feeds and VRF on Base.
- **Tested:** 89 / 89 on a Base mainnet fork, plus a rehearsal of the mainnet deploy ([TESTING.md](TESTING.md)).
  [Mainnet traction: N wallets, N packs, from Basescan.]

## Compliance
- 18+ only. US persons and US territories are blocked (HTTP 451), along with a conservative list of countries where paid
  random packs may count as gambling. A buyer statement is required ([docs/LEGAL.md](docs/LEGAL.md)).
- No token. No claim of shareholder rights. No implied endorsement by Coinbase, Base, Chainlink, BaseStonk or any listed company.
- Traction will only count other people's wallets (§13).

## Testnet / mainnet statement
[Today:] every transaction is on a local fork of Base mainnet, with real contracts and state. Mainnet waits on funding;
the runbook is [docs/MAINNET.md](docs/MAINNET.md). Rules §5: testnet entries are not judged less favorably.
[After mainnet: the Basescan links.]
