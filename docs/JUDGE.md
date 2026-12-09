# Goral v2: self-judgment (Nov 29 2026)

Judged on Base Stocks Maxxing's own terms. The Quest Page shows no criteria, so Official Rules §7 applies (equal
weights). The Nov 22 brief's split (traction 50%, product 25%, building in public 25%) is shown too. I don't round up.

## Score by criterion
| Criterion | v1 | **v2** | Why |
|---|---|---|---|
| **Product quality** | 8.5 | **9.0** | Every feature Nick asked for runs end to end on a Base fork: VRF, Chainlink prices, sell, gifts, Secret Santa, clubs, reactions, share cards, partners, agent. 89/89 tests, a passing mainnet rehearsal, and a premium UI at 375 and 1440 px. Held back by: fork only; a single fulfillment path for VRF on the fork (our key on the real coordinator); no in-app marketplace. |
| **Fit to the track** (Meme & Community) | 8 | **9.5** | Builds two of Base's own example ideas to the letter of their "Show us" lines: giftable stock collectibles (create, send, claim, ineligible claim refused, expired claim refunded) and stockholder clubs (join by holding, use a perk, lose it after selling). Also memes: reactions, share cards, leaderboards. |
| **Base integration** | 8 | **8.5** | Builder Codes, Base Account, paymaster proxy, x402, Basenames (forward-resolved for gifts), mini-app manifest and embeds; Chainlink VRF and feeds on Base; BaseStonk and the Coinbase registry live. The real Builder Code, CDP key and Farcaster association are still Setup required. |
| **Innovation** | 8 | **8.5** | Gacha exists, but stock-backed cards under a five-Grail lock, VRF-dealt Secret Santa with sealed stock packs, and holder-gated packs with on-chain eligibility loss are new on Base. |
| **Traction** | 1 | **1** | Not on mainnet yet, so no outside wallets. |
| **Building in public** | 1 | **1** | No X posts yet. The film is ready. |

**Totals**
- **Equal weights, six criteria:** (9.0 + 9.5 + 8.5 + 8.5 + 1 + 1) / 6 = **6.25 / 10**. v1 scored 5.75.
- **The Nov 22 split** (traction 50, product 25, building in public 25): 0.5 + 2.25 + 0.25 = **3.0 / 10**. v1 scored 2.9.
- **As a product,** with nothing that only Nick can fix holding it back: **9.0**. v1 scored 8.5.

## What moves it to 9 overall (only Nick)
1. Deploy to mainnet: about $66 ([MAINNET.md](MAINNET.md)). Real non-US players then move traction off 1.
2. Post the film on X tagging @buildonbase and keep posting through Dec 12: building in public.
3. Builder Code, `CDP_API_KEY`, and the Farcaster account association, so the mini app and sponsored gas go live.

## The film
Scored separately in [FILM-JUDGE](FILM-JUDGE.md).

## Re-judged December 9 2026
What changed today: every collector screen fails honestly (trade-up, landing and the error wording itself, with
Goral's custom reverts in plain words), the sell confirmation states the USDC paid from the `Sold` event, a sent gift
can be passed on with one tap, share pages carry full preview tags, the desktop nav reaches the card market, sheets
manage focus, proof rows wrap cleanly at 375 px, the drop countdown reads in days, and an eligibility FAQ. Tests:
core 8 → 23, server 11 → 16, MCP 3 → 5, and a new web suite of 10; the 38 Foundry tests are unchanged. The submission
form, X post drafts and film plan are written; posting them is Nick's.

| Criterion | Nov 29 | **Dec 9** | Why |
|---|---|---|---|
| Product quality | 9.0 | **9.2** | Error, empty and Setup-required states on the newer collector screens, readable errors, more tests. Still fork only |
| Fit to the track | 9.5 | **9.5** | Unchanged: gifts, holder clubs, Secret Santa, memes, market, drops |
| Base integration | 8.5 | **8.5** | Unchanged; Builder Code, CDP key and Farcaster association are still Setup required |
| Innovation | 8.5 | **8.5** | Unchanged |
| Traction | 1 | **1** | Still nothing on mainnet and no outside wallets |
| Building in public | 1 | **1** | Seven posts are drafted, none posted yet |

- **Equal weights:** (9.2 + 9.5 + 8.5 + 8.5 + 1 + 1) / 6 = **6.28 / 10** (was 6.25).
- **The 50/25/25 split:** 0.5 + 2.3 + 0.25 = **3.05 / 10** (was 3.0).
- **As a product:** **9.2** (was 9.0).

The two criteria at 1 move only with Nick: posting the demo and the drafted posts lifts building in public to about
6–7 within days, and the ≈ $66 mainnet deploy is what lets real wallets count as traction.
