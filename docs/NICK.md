# Goral: what only Nick can do, in order

Checked on **Nov 29 2026** against base.org/stocksmaxxing and its Official Rules.

## First: which track, because the team already has three entries
- The rules (§5): "each Entrant or Team may submit one (1) Submission per Track". There are three tracks.
- Our planned entries already use all three:
  - Clashy Base: Meme & Community.
  - Orak Base: Agentic Stock Finance.
  - Noren: Programmable Stock Markets.
- **Goral fits Meme & Community best.** "Giftable stock collectibles" is one of Base's own example ideas for that track, and
  "holder clubs" matches the sector sets. It would also fit Programmable Stock Markets.
- So Goral can only be entered if it **replaces** one of those (Clashy in Meme, or Noren in Programmable), or if a
  different team enters it.

  **The call is Nick's.** My recommendation: if Clashy's games-take-real-perps story is stronger on camera, keep Clashy and
  ship Goral as portfolio. If Goral's film lands better, swap it into Meme & Community.
- Deadline for any entry: **Dec 12 2026, 23:59 UTC**. The Quest Page FAQ and Rules §2 both say so; the stale "Dec 5" is
  on the application form.

## Steps (each one is BLOCKED until Nick does it)
| # | What | Command / where | Minutes |
|---|---|---|---|
| 1 | Pick the track or decide portfolio (above) | — | 5 |
| 2 | Register the Builder Code at base.dev | set `BASE_BUILDER_CODE` in `.env` | 10 |
| 3 | (Optional) CDP client key with the Base paymaster on | `CDP_API_KEY` in `.env` | 10 |
| 4 | Dry run on mainnet (reads only, prints the deployer address and what to fund) | `cd packages/server && GORAL_NETWORK=mainnet npx tsx scripts/deploy.ts` | 2 |
| 5 | Fund the deployer printed by step 4 (amounts in [MAINNET.md](MAINNET.md)) | from your wallet | 10 |
| 6 | Deploy for real | `GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH BASE_BUILDER_CODE=<code> npx tsx scripts/deploy.ts --yes` | 10 |
| 7 | Host behind Cloudflare (for `cf-ipcountry`) | `docker compose -f docker-compose.yml -f docker-compose.mainnet.yml up -d server` on a host | 30 |
| 8 | Record the film from [FILM.md](FILM.md) on the hosted app, post it on X tagging @buildonbase | X | 20 |
| 9 | Fill the submission form from `HACKATHON_SUBMISSION_FORM.md` | the Quest Page form | 15 |
| 10 | At the end: sweep revenue and free stock back (cards keep theirs) | `… scripts/deploy.ts --sweep-only --return <your address>` | 5 |
