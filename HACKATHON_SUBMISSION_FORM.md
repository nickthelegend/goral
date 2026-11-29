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
| Describe your project in 1-2 sentences | Goral sells foil stock packs on Base: rip one for $1 of USDC, Pyth Entropy draws the cards on chain, and every card is an NFT backed 1:1 by real Coinbase tokenized stock (NVDAc, TSLAc, SPCXc, AAPLc), so the rarest pulls hold the most stock. The odds are frozen on chain, the expected value is published, and anyone can re-derive any card from Pyth's own events. |
| Current stage | Prototype on a Base mainnet fork. [Live on Base mainnet once funded] |
| Does your project have a token? | No |
| Entry type | Build New |
| Intended Base track | Meme and Community Economies |
| Launch partners | Bankr (no integration yet); BaseStonk (no integration yet) |
| Product or demo URL | **NICK**: [hosted URL], https://github.com/nickthelegend/goral |
| X post with the demo video (tags @buildonbase) | **NICK**: [link] |
| Track(s) | Meme and Community Economies only (one project, one track) |

## What was built during the Quest Period (Nov 5 – Dec 12 2026)
Everything. The repository's first commit is Nov 29 2026.
- **Contract:** Goral.sol, with 22 fork tests.
- **Server:** reads, keeper, x402, agent, geo gate, paymaster, deploy, e2e.
- **MCP server and web app.**
- **Art:** generated with ChatGPT for this project ([assets/CREDITS.md](assets/CREDITS.md)).

The Basenames resolver, the x402 wiring and the paymaster proxy are adapted from the same team's Orak Base code, also
written during this Quest Period. Open-source parts are used under their licenses:
- OpenZeppelin Contracts 5.4 (MIT);
- forge-std;
- viem;
- the x402 packages;
- Hono;
- React;
- @base-org/account.

## Why it fits the track
- **Communities around tokenized equities.** Sector sets (Musk-verse, Silicon Valley, Full Binder) turn collecting into
  a club: complete one and every card in it holds 10–15% more stock. Cards are ERC-721s, so they trade and gift
  anywhere. A pack can be bought straight into a friend's wallet.
- **It brings new people to tokenized stocks.** Ripping a pack is fun. The prize is real stock, not a points balance,
  and burning a card hands over the NVDAc or TSLAc itself.

## Why it should win
- **Honest by construction:**
  - odds frozen with an on-chain hash;
  - EV published (92.13% per card);
  - a pack sells only while the vault can pay a top-rarity card for every slot in it;
  - the owner can't touch stock that backs a card.
- **Provably fair, in public:** Flip any card re-derives its rarity from Pyth Entropy's `Requested` and `Revealed`
  events.
- **Agent-ready:**
  - a Claude Haiku guide with visible tool calls that tells you the odds before you rip;
  - an MCP server;
  - x402 rips: an agent with only USDC, and no ETH, buys a pack in one HTTP call.
- **Base done properly:** Builder Codes on every call, Base Account batches, a CDP paymaster proxy, x402, Basenames.
- **Tested:** 59 / 59 on a Base mainnet fork, plus a rehearsal of the mainnet deploy ([TESTING.md](TESTING.md)).
  [Mainnet traction: N wallets, N packs, from Basescan.]

## Compliance
- 18+ only. US persons and US territories are blocked (HTTP 451), along with a conservative list of countries where paid
  random packs may count as gambling. A buyer statement is required ([docs/LEGAL.md](docs/LEGAL.md)).
- No token. No claim of shareholder rights. No implied endorsement by Coinbase, Base, Pyth or any listed company.
- Traction will only count other people's wallets (§13).

## Testnet / mainnet statement
[Today:] every transaction is on a local fork of Base mainnet, with real contracts and state. Mainnet waits on funding;
the runbook is [docs/MAINNET.md](docs/MAINNET.md). Rules §5: testnet entries are not judged less favorably.
[After mainnet: the Basescan links.]
