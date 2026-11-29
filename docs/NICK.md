# Goral: what only Nick can do, in order

Checked on **Nov 29 2026** against base.org/stocksmaxxing and its Official Rules.

## First: submit under a different team than Clashy Base (Nick decided Nov 29: "keep both")
Goral goes in **Meme & Community Economies**, and Clashy Base stays there too. The Official Rules
([base.org/stocksmaxxing/rules](https://www.base.org/stocksmaxxing/rules), read Nov 29 2026) say:

- §5: "Unless the Quest Page says otherwise, each Entrant or Team may submit one (1) Submission per Track."
- §4: "Entrants may enter as individuals or as teams of up to five (5) individuals, unless the Quest Page sets a
  different team size (a "Team")." and "Every Team member must be an eligible Entrant."
- §4: "Each Team must name one member as its representative (the "Team Representative")."
- §5: "Submissions made through automated means, multiple accounts, or identities other than the Entrant's own are void."

**Pick which team** submits Goral. It must not be the Clashy Base team, and the form must use that team's real people
and their own accounts.

**Risk to weigh before you pick.** The cap reads "each Entrant **or** Team". The rules never say whether one person may
sit on two teams in the same track. A strict reading counts you, as an Entrant, once per track, so if you are a member of
both the Clashy team and the Goral team in Meme & Community, a judge could void one of them. Two ways to lower that risk:
1. The Goral team's representative and members are people who are not on the Clashy Base team (you credited in the README
   rather than listed as a member), or
2. ask Base before Dec 12 (the Quest Page or the Base Discord) whether one person may be on two teams in one track, and keep
   the answer.

Nothing in the repo names a team; the form leaves every team field to you.
- Deadline: **Dec 12 2026, 23:59 UTC**. The Quest Page FAQ and Rules §2 both say so; the stale "Dec 5" is
  on the application form.

## Steps (each one is BLOCKED until Nick does it)
| # | What | Command / where | Minutes |
|---|---|---|---|
| 1 | Pick the team that submits Goral in Meme & Community (not the Clashy Base team; see the risk above) | — | 5 |
| 2 | Register the Builder Code at base.dev | set `BASE_BUILDER_CODE` in `.env` | 10 |
| 3 | (Optional) CDP client key with the Base paymaster on | `CDP_API_KEY` in `.env` | 10 |
| 4 | Dry run on mainnet (reads only, prints the deployer address and what to fund) | `cd packages/server && GORAL_NETWORK=mainnet npx tsx scripts/deploy.ts` | 2 |
| 5 | Fund the deployer printed by step 4: **60 USDC + 0.0035 ETH ≈ $65.70** (0.002 ETH of it funds the Chainlink VRF subscription; [MAINNET.md](MAINNET.md)) | from your wallet | 10 |
| 6 | Deploy for real | `GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH BASE_BUILDER_CODE=<code> npx tsx scripts/deploy.ts --yes` | 10 |
| 7 | Host behind Cloudflare (for `cf-ipcountry`) | `docker compose -f docker-compose.yml -f docker-compose.mainnet.yml up -d server` on a host | 30 |
| 7b | (Optional) Sign the Farcaster account association for the hosted domain, so the share pages open as a Base App / Farcaster mini app | Farcaster's manifest tool → `FARCASTER_ACCOUNT_ASSOCIATION` in `.env` | 10 |
| 7c | Watch the VRF subscription balance after the first rips; top it up if it runs low | Chainlink's VRF app (the deployer owns the subscription) | 2 |
| 8 | Upload the film (`film/renders/goral-film-v3.mp4`), post it on X tagging @buildonbase | X | 20 |
| 9 | Fill the submission form from `HACKATHON_SUBMISSION_FORM.md` | the Quest Page form | 15 |
| 10 | At the end: sweep revenue and free stock back (cards keep theirs) | `… scripts/deploy.ts --sweep-only --return <your address>` | 5 |
