# Goral film: judgment of v2 (Nov 29 2026)

**File:** `film/renders/goral-film-v2.mp4`, 1:42, 1920×1080, H.264 + AAC, −14.2 LUFS. It is local, not in git; upload it
to Loom or YouTube for the X post. The source is the HyperFrames project in [film/](../film), with
[film/REVIEW.md](../film/REVIEW.md).

## Score: 7.5 / 10
I score against Nick's film rules and the review checklist, without rounding up.

| What Nick asks for | v2 | Score |
|---|---|---|
| The story first, in plain language | 0:00–0:14: a foil pack, "the prize is usually cardboard", the card flips to "real stock inside every card" | 9 |
| The real product, live, showing the whole app | 0:14–1:35: the real app on a Base mainnet fork, recorded by a script (`scripts/film-capture.mjs`). There is a full-width desktop shot, then the phone shown whole, with no zoom past 1.0 | 8 |
| Proof beats | The fork tag with its block; the published EV; the vault amounts (real fork deploy numbers); Flip re-deriving a card; the x402 e2e result | 8 |
| Honesty | The NVIDIA pull was five Commons, and the film says so on screen ("$0.50 of NVDAc from $1. Those are the odds, on camera"). Nothing is staged. A real Tesla Epic 10× appears in the binder and is burned for its stock | 10 |
| Voice | Local Chatterbox (bf_isabella), every line checked with whisper; two lines regenerated with phonetic spellings ("Pith") | 8 |
| Music | A MusicGen bed made for this film (shared with no other entry), about 12 dB under the voice. **Measured, not heard** | 6 (unknown quality) |
| Look | The app's own deep-space violet, Tilt Warp titles, generated pack and card art | 8.5 |
| The WOW moment | The tear-to-buy and the Flip proof are strong; a rare pull lands only in the binder or burn beat, not in the reveal | 6.5 |
| Sharpness | The phone footage is Playwright's 375-px screencast upscaled 2× (lanczos), so it is readable but soft next to the vector titles | 6.5 |

## What gets it to 9
1. **Mainnet footage.** Re-run `scripts/film-capture.mjs` against the hosted mainnet app, and cut in one Basescan view of
   a real rip (the pack tx and Entropy's reveal). Needs Nick's deploy.
2. **Sharper phone footage.** Record a 750 px CSS viewport with the page zoomed 2×, or Chrome's device-pixel
   screencast, instead of upscaling 375 px.
3. **A rare pull in the reveal,** without staging it: record several real rips and say on screen which pack it was and
   how many were ripped. Never pass a rare pull off as typical.
4. **Listen to the mix once** (a human ear); swap the MusicGen bed if it sounds thin.
5. **Tap indicators** on the phone footage so viewers see where the finger goes.
