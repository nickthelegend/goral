# Goral asset credits

## v4 (Nov 30 2026): purple-crystal objects, packs and mascot options (Seter night)
Generated with ChatGPT (OpenAI image model) on 2026-11-30 in Nick's Chrome, one image per message in one chat, each
downloaded as a blob, following [docs/ART.md](../docs/ART.md). Every object prompt ended with the style line:
"Glossy translucent purple-crystal 3D render: a faceted, translucent crystal-glass body in deep violet #6b55e0 with a soft lavender inner glow, a bright lavender #b9adff rim light, small porcelain-white #f4f3ef satin details, soft studio lighting on a dark night scene, crisp reflections and gentle caustics, rounded bevelled edges, premium collectible feel, centred single subject, transparent background (no background, no ground shadow), square 1024x1024, no text, no letters, no numbers, no logos." Mascot prompts used the same material plus "a tiny friendly face of two soft rounded eyes and a small smile ...
not a gorilla, not a fighter, not any existing brand character". Converted locally to WebP (cwebp q84, 640 px; packs
cropped to their alpha bounds and fitted to 632x960).

| File | Prompt subject |
|---|---|
| `3d/goral-3d-hero.webp` | a sealed crystal pack bursting open, five crystal cards fanning out, lavender light, one gold `#e3bd6b` glint, shards |
| `3d/goral-3d-pack.webp` | a sealed booster pack, crimped seams, light leaking from a hairline tear |
| `3d/goral-3d-pack2.webp` | two sealed packs fanned and overlapping, a star sparkle inside |
| `3d/goral-3d-card.webp` | a collectible card, crystal frame, holographic lavender sheen, empty medallion |
| `3d/goral-3d-capsule.webp` | a gacha capsule, porcelain seam band, slightly open with lavender glow |
| `3d/goral-3d-coin.webp` | a ticker coin on edge with an engraved rising price line |
| `3d/goral-3d-dice.webp` | a rounded die with porcelain pips, tumbling, tiny sparks (Chainlink VRF) |
| `3d/goral-3d-vault.webp` | a chunky vault safe, porcelain dial and handle |
| `3d/goral-3d-gift.webp` | a gift box with a porcelain satin ribbon and bow |
| `3d/goral-3d-megaphone.webp` | a megaphone, porcelain handle, sparkles leaving the bell |
| `packs/{nvda,tsla,spcx,aapl}.webp` | a blank front-facing pack with an inner glow in the stock's colour (acid green, crimson, silver-white, pearl); the app lays the real logo and name on top |
| `mascot/options/goral-mascot-{a-goral,b-capsule,c-pack,d-dice}.webp` | four mascot options: a baby goral hugging a pack, a capsule holding a card, a waving pack, a hopping die. Not in the product until Nick picks one |

The v3 Kotoba enamel files were replaced in place (same paths); git history keeps them. The v2 rarity frames
(`frames/r0..r7`) stay: they carry the rarity colours.

## v3 (Nov 29 2026, replaced): Kotoba-style 3D objects and mascot options
Generated with ChatGPT (OpenAI image model) on 2026-11-29 in Nick's Chrome, following [docs/ART.md](../docs/ART.md). Each
object prompt ended with: "Glossy 3D object render in a soft clay-toy style with a polished vitreous-enamel finish, like a
premium designer vinyl toy: smooth rounded forms, warm marigold gold #ffb03b enamel, cream #f7efe6 enamel details, a thin
espresso-black #1d1a17 rolled rim on the edges, a soft warm peach rim light, soft studio lighting, crisp glossy
reflections, rounded bevelled edges, gentle chunky toy proportions, centred single object seen at a slight three-quarter
angle, transparent background (no background, no ground shadow), square 1024x1024, no face, no eyes, no text, no
letters, no numbers, no logos." Converted locally to 640 px WebP (cwebp q84).

| File | Subject |
|---|---|
| `3d/goral-3d-pack.webp` | a sealed booster pack, crimped cream seams, a tear-strip |
| `3d/goral-3d-pack2.webp` | an opened pack, three holographic gold cards fanning out |
| `3d/goral-3d-card.webp` | a foil trading card with an embossed rising stock chart |
| `3d/goral-3d-capsule.webp` | a gacha capsule, a foil card glowing in its glass dome |
| `3d/goral-3d-coin.webp` | a ticker coin with a rising zigzag arrow |
| `3d/goral-3d-dice.webp` | a soft-cornered die mid-roll (Chainlink VRF) |
| `3d/goral-3d-vault.webp` | a vault safe with three coins |
| `3d/goral-3d-gift.webp` | a gift box, lid lifted, warm light inside |
| `3d/goral-3d-megaphone.webp` | a megaphone with sound waves, a heart and a star |
| `mascot/options/goral-mascot-{a-goral,b-capsule,c-pack,d-dice}.webp` | four mascot options with the same material plus a face: "two small glossy espresso oval eyes with a white glint and a small wide open happy grin". Not used in the product until Nick picks one |

## v2 (Nov 29 2026): the premium set
Generated with ChatGPT (OpenAI image model) on 2026-11-29 for Goral, in Nick's Chrome, following [docs/ART.md](../docs/ART.md).
Each prompt began with "Create an image:" and ended with the shared style line:
"Premium studio product photography, photoreal, matte black materials, fine iridescent foil only at the edges, one
cobalt-blue (#2f6bff) rim light from the upper left, crisp reflections, luxury collectible, no text, no logos, no letters,
no numbers anywhere." Post-processing (crop to content, resize, WebP q84–88, OG crop to 1200x630) was done locally with
Pillow.

The generated art carries **no text and no logos**: the app lays the real stock logos (below) and names over the blank
packs, so no trademark is redrawn by a model.

| File | Prompt (subject) |
|---|---|
| `packs/nvda.webp` | a single sealed trading-card booster pack standing upright, turned slightly right, crimped seals, matte black foil with a thin vivid green (#76B900) iridescent stripe along its left edge, the front completely blank; transparent PNG, portrait 1024x1536 |
| `packs/tsla.webp` | the same pack, the stripe vivid red (#E31937) |
| `packs/spcx.webp` | the same pack, the stripe cool silver-white (#C9D1E0) with a faint starfield shimmer |
| `packs/aapl.webp` | the same pack, graphite satin foil, the stripe soft pearl white (#E8E8ED) |
| `frames/r0.webp` | the face of a blank premium collectible trading card, flat and front-on, edge to edge: a thin brushed pewter (#a8a29a) foil border, a near-black field with a fine engraved guilloché pattern and a faint warm glow from the bottom; matte; empty centre |
| `frames/r1.webp` | same layout, soft mint (#5fd3a5) border with satin sheen |
| `frames/r2.webp` | same layout, sky-blue holographic (#4aa8ff) border, fine diagonal light streaks |
| `frames/r3.webp` | same layout, violet holographic (#9b7bff) border, scattered holographic sparkles |
| `frames/r4.webp` | same layout, hot-pink prismatic (#ff5ca8) border, prismatic light beams from the bottom |
| `frames/r5.webp` | same layout, thicker polished amber-gold (#ffb547) border with filigree corners, gold sparks |
| `frames/r6.webp` | same layout, molten orange-red (#ff6a3d) border with ember sparks and flame light up the sides |
| `frames/r7.webp` | the rarest card: a dazzling white-gold prismatic hologram border with ornate filigree, a starburst of light rays, diamond glints |
| `brand/icon.png`, `brand/apple-touch-icon.png` | an app icon: a small matte-black ceramic graded card slab, bevelled cobalt edge, an embossed curved goat horn, one gold dot, on a near-black rounded tile; square 1024 |
| `mascot/goral.webp` | a small sculpted figurine of a Himalayan goral sitting calmly, matte black ceramic, horn tips catching the cobalt rim light, a gold dot on its collar; transparent |
| `bg/stage.webp` | an empty dark stage from slightly above: one cobalt spotlight cone onto a glossy black floor, faint haze, a reflection pool; landscape 1536x1024 |
| `brand/og.jpg`, `brand/og.webp` | the same stage: four sealed matte-black packs fanned (green, red, silver-white and pearl stripes) and three blank cards in front (blue holographic, gold, white-gold prismatic); left third empty; landscape 1536x1024 |

## Stock logos
`logos/*.png` are each company's icon from Coinbase's tokenized-stock registry (`api.coinbase.com/v1/tokenized-stocks`,
`icon_url`). NVIDIA, Tesla, SpaceX and Apple names and logos are trademarks of their owners, used only to identify the
tokenized stock a pack holds; no endorsement, sponsorship or affiliation is implied.

## v1 (kept only for the v1 film)
`bg/space-*.webp`, `sprites/*.webp` and `mascot/goral-cheer.webp` are the v1 set (violet space look), generated with
ChatGPT on 2026-11-29; the app no longer uses them.
