# REVIEW: Goral film v2

## Creative calls
- **Storyline:** a hook made of the generated NVIDIA foil pack, then the problem ("the prize is usually cardboard"),
  the turn (the card flips to an Epic holding NVDA), then the real app on a fork beat by beat, then an end card. I did
  not build the "ripStokx comparison" storyline or a "Grail chase" one: the first is a competitor read-out, and the
  second would need a staged pull.
- **The footage is all real:**
  - the phone and desktop app recorded by `scripts/film-capture.mjs` on a base-anvil fork of Base mainnet (block
    63,760,249);
  - each beat's offset comes from `test-results/film/marks.json`.
- **No staging:** the NVIDIA pack drew five Commons, and the copy says so. A real Tesla Epic 10× (card #9) appears in
  the binder and is burned for its TSLAc.

## Measured vs looked at
- **Measured:**
  - `hyperframes check`: ok, 0 errors;
  - loudness −14.2 LUFS integrated;
  - music-only stretch −29.5 dB, voice stretch −17.5 dB mean;
  - every voice line transcribed with whisper (base.en) and matched to the script. Note that whisper hears "Goral" as
    "Gural" in some lines.
- **Looked at:** contact sheets of the render, the seam strips and the 360-px phone sheet.
- **Not checked by ear:** the music and the mix.

## Weakest shot
The NVIDIA reveal (0:44–0:56): the footage is soft (375 px upscaled), and five Commons is an honest but quiet payoff.
With more time, record at 2× device pixels and rip several packs, saying on screen how many.

## Warnings kept on purpose
- `timeline_track_too_dense` / `nested_media_start_basis_ambiguous`: one product scene holds 8 clips of the same
  recording, cut at the beat marks; the media starts are local on purpose.
- `container_overflow` / `panel_out_of_canvas` (info): the phone's glow and the space background bleed past their
  boxes by design.
