# REVIEW: Goral film v3

## Creative calls
- **Product first:** the film opens on the live landing (Nick's film rules), not a story card. The landing's live card
  already shows the latest pull, a Legendary 25×, and the film then earns it.
- **The rare pull, unstaged:** `scripts/film-capture.mjs` kept ripping NVIDIA packs until one held a Super Rare or
  better. Pack 6 drew a Legendary 25×. Packs 2–5 play at a labelled 4× with a pack counter, so the viewer sees every
  pack.
- **Proof on screen:** Flip on desktop for card #29 (the Legendary): the VRF proof verified, the output equal to the
  coordinator's event, the roll in the Legendary range.
- **The share beat** shows the share card for the same pull, drawn by the server's renderer (`renderShareCard`) from
  pack 6's on-chain record (`marks-v3.json`, `ripLog`).

## Measured vs looked at
- **Measured:**
  - `hyperframes lint`: 0 errors.
  - Loudness −14.9 LUFS integrated.
  - Voice stretches about −18 dB RMS; music-only stretches −29.5 dB.
  - Bed bands before and after EQ (`scripts/mix-bed.py`).
  - Each voice line through whisper, then the whole mix through whisper.
- **Looked at:** 19 snapshot frames across the film (contact sheets) and stills of the capture.
- **Not checked by ear:** the music.

## Fixed during review
- **The bed stopped at 77 s.** Running the mixer as one ffmpeg graph truncated the ducked bed; it is now three steps.
- **The phone showed the agent behind the share card:** the clip is shortened and the phone steps aside.
- **The fork tag overlapped the full-frame desktop beats:** it now hides during them.
- **The share card's headline ran under the card art:** it now wraps into two lines.

## Warnings kept on purpose
- `nested_media_start_basis_ambiguous`: clip starts are local to the product composition by design.
- `timeline_track_too_dense`: one composition holds the cut list.
