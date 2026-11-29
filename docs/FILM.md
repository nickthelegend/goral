# Goral: the demo film (v3)

**Built:** v3 is rendered from the HyperFrames project in [film/](../film) and judged in [FILM-JUDGE.md](FILM-JUDGE.md).
The X post needs a video demo tagging @buildonbase (Official Rules §5).

## Rules for this film (Nick's)
- **Open on the live product,** not a story card: the first frame is the real landing.
- **Only real footage of what ran:** the v2 app on a Base mainnet fork, recorded by `scripts/film-capture.mjs` with
  Chrome's screencast at device pixels (phone 750×1624, desktop 1920×1200). Real output is never text-edited; speed-ups
  are labelled on screen.
- **A rare pull, honestly:** six NVIDIA packs were ripped on camera and the film says so ("pack 6 of 6"). Packs 2–5 run
  at 4× with a counter; the sixth drew a real **Legendary 25×** (1 in 1,000 per card), $5.80 of NVDAc from $1.
- **The whole app:** packs, odds, the rip, the VRF proof (Flip), instant sell, gifts to a Basename, Secret Santa,
  reactions and the share card, leaderboards, the agent.
- **Look:** the app's own stage black and cobalt, Gantari and Fira Mono, the ChatGPT stage and OG art.
- **Voice:** local Chatterbox (bf_isabella), every line checked with whisper.
- **Music:** the MusicGen bed, high-passed, its sub-bass shelved and ducked under the voice (`film/scripts/mix-bed.py`),
  measured band by band.

## Beats (121 s)
| Time | On screen | Voice |
|---|---|---|
| 0:00–0:06 | The live landing (desktop): spotlit pack, the latest real pull | "Rip a one-dollar pack on Base, and every card holds real stock." |
| 0:06–0:16 | Phone: the pack shelf, then the odds sheet | "NVIDIA, Tesla, SpaceX, Apple. The odds are frozen on chain… on average, you get back less than you pay." |
| 0:16–0:30 | The tear, the statement, VRF drawing, the first cards | "The tear is the buy. Chainlink VRF draws every card, with a proof the coordinator checks on chain." |
| 0:30–0:33 | Pack 1's total: $0.70 | "First pack: seventy cents of real NVIDIA stock, from a dollar. That's the honest part." |
| 0:33–0:44 | Packs 2–5 at 4×, the pack counter | "So we kept ripping, on camera." |
| 0:44–1:01 | Pack 6: a Rare, then the **Legendary 25×**, $5.80 | "Pack six: a Legendary. Twenty-five times the stock…" |
| 1:01–1:12 | Flip on desktop: card #29 (the Legendary), proof verified, the roll | "Don't trust us. Flip any card…" |
| 1:12–1:19 | Sell: KyberSwap quote, minimum, sold | "Want cash instead? Sell any card for USDC in one tap…" |
| 1:19–1:31 | Gift a sealed pack to jesse.base.eth, locked 3 days; a Secret Santa | "Or gift real stock…" |
| 1:31–1:42 | The feed and a reaction; a share card; the leaderboard podium | "Every pack you open is a post…" |
| 1:42–1:55 | The agent: tool calls, then a Gift button | "And ask the agent first…" |
| 1:55–2:01 | End card | "Rip a pack. Pull real stock." |
