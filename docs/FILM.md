# Goral: the demo film

**Built:** v2 (1:42) is rendered from the HyperFrames project in [film/](../film), judged 7.5 / 10 in [FILM-JUDGE.md](FILM-JUDGE.md). The table below was the plan; the cut follows it except where FILM-JUDGE notes otherwise.

The X post needs a video demo tagging @buildonbase (Official Rules §5). Target **2:30**, hard limit 3:00.
Built in HyperFrames (HTML → video): the story first, then the live product. The voice is local Chatterbox, checked
line by line with whisper.

## Rules for this film
- **Story, then product.** About 25 seconds of plain-language story ("everyone loves ripping packs; the prize is
  usually cardboard"), then the live app full-width for the rest.
- **Only real footage of what ran:** screen recordings of the app on the Base mainnet fork, each tagged in a corner
  "Base mainnet fork · block N". Real output is never text-edited; anything hidden gets a visible box.
- **Full-width screens.** Measured zooms only (z ≤ 1.35, a still checked for each). No caption boxes: the UI's own words
  carry it, plus one closing line.
- **Look:** the app's own deep-space violet `#0A0420`, teal `#1FE5E0`, gold `#FFC65E`; Tilt Warp titles. A scored music
  bed shared with no other entry.

## Beats
| Time | On screen | Voice |
|---|---|---|
| 0:00–0:06 | Black. A foil pack (the generated NVIDIA pack) spins in, light catches the foil | "Ripping packs is the best feeling on the internet." |
| 0:06–0:14 | Three packs fan out; the card inside is a blank cardboard rectangle | "But what's inside is usually cardboard. Odds you can't see, and a prize that's worth nothing." |
| 0:14–0:24 | The blank card flips to a Goral card: an NVDA logo, "10×", a stock amount | "Goral puts real stock in every card. Coinbase tokenized stock, on Base." |
| 0:24–0:40 | **Live app, 375 px phone frame beside the 1440 view:** the Packs shelf, the live Chainlink price, "EV 92.13% per card", "Vault covers N packs" | "Pick a pack. The odds are on chain, frozen. The expected value is published, and the vault has to hold enough stock for five Grails before a pack can sell." |
| 0:40–1:00 | The Rip screen: a finger drags the tear strip; the wallet confirms; "Pyth Entropy request #N: waiting for the reveal"; the tear sprite | "The tear is the buy. A dollar of USDC, then Pyth Entropy draws every card on Base." |
| 1:00–1:25 | Cards come out one by one: Common, Uncommon, a Rare with the burst; the pack total screen | "Each card is an NFT holding real NVIDIA stock. Rarity is just how much stock." |
| 1:25–1:45 | Binder: the cards valued at the live price; the Musk-verse set fills; Claim; units grow 10% | "Collect a set and every card in it gets more stock." |
| 1:45–2:00 | Card detail → Burn for NVDAc: the NVDAc lands in the wallet | "Hold it, trade it, or burn it and the stock is yours." |
| 2:00–2:15 | Flip: card number in, Entropy's events, the roll, the highlighted row, "✓ matches" | "And don't trust us: flip any card and redo the draw from Pyth's own events." |
| 2:15–2:25 | The agent: "What are the odds of a Grail?" with the tool calls; "Rip a Tesla pack" puts a Rip button in the chat; an x402 rip by an agent wallet with no ETH | "Ask the agent first. Other agents can rip over x402." |
| 2:25–2:30 | End frame: "Goral · Rip a pack. Pull real stock." plus "18+ · not for US persons · built on Base" and the honest line "Recorded on a Base mainnet fork" | "Goral. Rip a pack, pull real stock." |

## Before recording
| Need | State |
|---|---|
| The fork stack running (chain, deploy, server) and the e2e green | Done on the fork (see TESTING.md) |
| Mainnet deployment, real Builder Code, hosted URL | **BLOCKED**: Nick (docs/NICK.md) |
| A Grail on camera | Never staged. A Grail is 1 in 50,000; if none comes up, the film shows the odds table, not a fake pull |
