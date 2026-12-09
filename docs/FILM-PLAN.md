# Goral · demo film plan (v4, the Seter-night build)

Replaces the v3 cut in [FILM.md](FILM.md), which shows the old cobalt look. The Quest needs a public demo posted on X
tagging @buildonbase; this is that film. Claude records it; Nick posts it.

## Rules (Nick's)
- **The live product in the first 15 seconds.** Frame one is the real landing in its Seter night look, not a title card.
- **Real runs only:** the current build on a fresh Base mainnet fork (`scripts/film-session.sh`), recorded by
  `scripts/film-capture.mjs` at device pixels (phone 750×1624, desktop 1920×1200). Never text-edit real output; label
  every speed-up on screen; redact with a visible box, never by editing.
- **Show the whole app,** full-width screens, measured zooms (z ≤ 1.35, a still checked for each).
- **Honest rare pull:** rip packs until a rare one lands and say how many it took ("pack N of N").
- **Voice:** local Chatterbox, every line checked with whisper (ElevenLabs only if Nick supplies a key). Small subtitles.
- **Music:** one scored bed, ducked under the voice; not shared with any other entry's film.
- **Length:** 2:30 main cut; a ≤ 3:00 cut is the Loom.

## Beats (≈ 150 s)
| # | s | Screen (real) | Line |
|---|---|---|---|
| 1 | 0–8 | Landing hero, crystal objects drifting, the live last-pull line | "Rip a pack. Pull real stock." |
| 2 | 8–20 | Pack shelf → odds sheet (EV, 1 in 50,000 Grail) | "A dollar of USDC, five cards. The odds are fixed in the contract, and you see the expected value before you pay." |
| 3 | 20–42 | Tear the pack → statement → VRF drawing → lavender flash → card flips | "Tearing is buying. Chainlink VRF picks every rarity, and each card holds real NVDAc." |
| 4 | 42–55 | Draw proof page for one card (25-draw-proof) | "Don't trust it. Redo it: the proof, the word, the roll, the rarity, re-derived in your browser." |
| 5 | 55–70 | Binder → card sheet → slide to sell, the KyberSwap minimum | "Sell any card for USDC in one transaction, never below the quoted minimum." |
| 6 | 70–88 | Gifts: send a sealed pack to jesse.base.eth with the Dec 25 chip; inbox unwrap | "Gift a sealed pack to a Basename. It stays sealed until the date you pick." |
| 7 | 88–100 | Secret Santa circle dealt by VRF | "Secret Santa, dealt by VRF, so nobody gets their own." |
| 8 | 100–115 | Trade-up (five → one) and its proof; card market floor by rarity | "Fuse five cards into one a tier up, or list any card for USDC; the stock moves with it." |
| 9 | 115–125 | Limited drop countdown and "left" count; badges showcase | "First Edition: 100 packs, seven days, the cap enforced on chain." |
| 10 | 125–138 | Community feed reactions → meme card share sheet | "Every pull is a post: react on chain and share it as a meme card." |
| 11 | 138–150 | Landing again; text: github.com/nickthelegend/goral · @buildonbase | "Goral. Real stock, real randomness, on Base." |

## Proof beats to hold on screen
The fork's block number in the network pill, a tx hash opening in the explorer view, the VRF request id on the card
back, and the sell receipt's USDC amount.

## Blocked
- Mascot: Nick hasn't picked one ([logo and mascot options](shots/goral-logo-options.jpg)); the film uses the current
  placeholder mark, so it doesn't need re-recording when he picks unless he wants the mascot in it.
- Publishing: the Loom upload and the X post are Nick's ([post drafts](X-POSTS.md)).
