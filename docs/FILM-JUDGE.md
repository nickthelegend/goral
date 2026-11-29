# Goral film: judgment of v3 (Nov 29 2026)

**File:** `film/renders/goral-film-v3.mp4`: 2:01, 1920×1080, H.264 + AAC, −14.9 LUFS, 21 MB. It is local, not in git;
upload it for the X post. Source: the HyperFrames project in [film/](../film), with [film/REVIEW.md](../film/REVIEW.md).

## Score: 8.5 / 10 (v2 was 7.5)
Scored against Nick's film rules, without rounding up.

| What Nick asks for | v3 | Score | v2 |
|---|---|---|---|
| Open on the live product | Frame one is the real landing. Its live card already shows the latest pull, a Legendary 25×, which works as a hook | 9 | 9 (story first) |
| The real product, the whole app | Packs, odds, rip, Flip, sell, gift, Secret Santa, reactions, share card, leaderboards, agent: all real footage on a Base mainnet fork | 9 | 8 |
| A rare pull in the reveal, honestly | Six NVIDIA packs ripped on camera, a counter on screen. Packs 2–5 at a labelled 4×; the sixth reveals a **Legendary 25×** at 1×. Pack 1's $0.70 is shown and said ("the honest part") | 10 | 6.5 |
| Sharp phone footage | Chrome screencast at device pixels (750×1624), no upscale | 9 | 6.5 |
| Proof beats | Flip re-checks card #29's VRF proof on screen (proof ✓, output = the coordinator's event, roll in range); the fork tag throughout; the share card drawn from the pull's on-chain record | 9 | 8 |
| Gifting and meme-share beats | Gift to jesse.base.eth locked 3 days; Secret Santa join; a reaction; the Legendary's share card | 9 | absent |
| Voice | Chatterbox (bf_isabella). Every line checked alone with whisper, then the whole mix: all lines understood over the music, except "The tear" heard as "Betair" | 8.5 | 8 |
| Music | The MusicGen bed, high-passed at 45 Hz, sub shelved −7 dB, ducked under the voice: about 11.5 dB below the voice with no speech, more under it. **Measured, not listened to by a person.** | 7 | 6 |
| Look | The app's stage black and cobalt, Gantari, ChatGPT stage and OG art, the new mark | 9 | 8.5 |

## What gets it to 9+
1. **Mainnet footage:** re-run `scripts/film-capture.mjs` against the hosted mainnet app and cut in a Basescan view of a
   real rip and its VRF fulfillment. Needs Nick's deploy.
2. **A person listens to the mix once,** and swaps the MusicGen bed for a licensed or commissioned track if it sounds
   thin.
3. **One more voice take** of "The tear is the buy" so whisper hears "The tear".
