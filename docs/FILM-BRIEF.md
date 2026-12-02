# Goral recording brief for Claude

**Opening line:** “I’m giving a friend a sealed stock pack. They can check exactly how the draw assigned their cards.” Record the current build at 1440 × 900, with a 375 px insert for the recipient’s reveal. Use the on-screen label **Local Base mainnet fork · test USDC** throughout the product sequence. Aim for about two minutes. A public Loom plays well with the Quest’s X-post requirement. [Quest FAQ](https://www.base.org/stocksmaxxing) · [Submission fields](../SUBMISSION.md)

## Start a fresh recording session

On the project Mac, from this checkout, use the existing Base Foundry, pnpm and wallet tooling. A clean checkout also needs the installation steps in the README. Ports 8783 and 8780 must be available. Start the fork first so it holds the shared heavy and chain locks during the build. [Prerequisites](../README.md#run-it)

```sh
cd '/Volumes/Extreme SSD/Projects/grokbot/projects/goral'
sh scripts/fork-up.sh
pnpm --filter @goral/web build
cd packages/server
GORAL_NETWORK=fork GORAL_RPC=http://127.0.0.1:8783 GORAL_ANTHROPIC_ENV=/dev/null ANTHROPIC_API_KEY='' BASE_BUILDER_CODE=bc_goral_fork PORT=8780 node --import tsx src/main.ts
```

In a second terminal, confirm a live, ready fork and find the series to feature.

```sh
curl -fsS http://127.0.0.1:8780/api/health | jq '{ok,network,block,goral,vrf:.vrf.fulfiller}'
curl -fsS http://127.0.0.1:8780/api/packs | jq '.packs[] | {id,name,evBps,canBuy:.reserve.canBuy}'
```

Use two separate browser profiles, **Giver** and **Recipient**. In each, open `http://127.0.0.1:8780/#packs` → **Connect** → **Get test USDC**. In Recipient, open `/#binder` → **Profile** and copy the public address after `#profile/` in the URL. Keep the two profiles on the same fork. In Giver, open `/#gifts` → **Send**, select an available Foil pack, paste that address and leave the unlock field empty for an immediate claim. Confirm the buyer statement when prompted. Use the supported demo flow only where you can truthfully confirm it.

## Shot list

| Time | Action and what the audience should see | Evidence and criterion |
|---|---|---|
| 0:00–0:12 | Landing, then **Packs → Odds**. Hold on five cards, $1 test USDC and the Foil EV of 92.13%. Frame the network label. | Product utility and odds disclosure. [Contract tests](../packages/contracts/test/Fork.t.sol) |
| 0:12–0:40 | Record the giver sending and the recipient opening **Gifts → Inbox** in the second profile. Tear the sealed pack and hold on the actual cards drawn. Say how many stock units one card holds. | Giftable stock collectible, creation through claim. [Gift receipts, row 24](proof/submission-fork.json) |
| 0:40–1:03 | From **Community**, open the pull’s share preview. Use the local share URL below, click **Verify draw** on a card and show “Matches the card on chain,” the VRF request and its transaction. | Creativity and execution. The share opens this exact pack. The fork’s coordinator accepted a proof from the local keeper. [Verifier](../packages/server/src/reads.ts) |
| 1:03–1:22 | In Recipient, open `/#clubs`, create a club gated on the pulled stock, then show its shared binder. For NVIDIA or Tesla, open the matching holder series and show its published 97.05% EV. | Community utility. The separate fork receipt shows the perk closing after the last qualifying card is sold. [Row 23](proof/submission-fork.json) |
| 1:22–1:39 | In `/#binder`, select a card and **Sell for USDC**. Hold on the quote and enforced minimum. If a route is available, slide and show the receipt. If the quote service is unavailable, show the actual state and use the recorded test receipt for the prior sale. | Product execution and backing. [Sale and reserve checks](proof/submission-fork.json) |
| 1:39–1:52 | If Nick supplies independent public receipts, show the explorer’s chain, event, time window and counts. Otherwise keep the fork caption visible and show the local execution receipt, identifying it as a test run. | Traction (50% in Base’s launch announcement). Evidence for this criterion needs genuine users. Local test activity is product evidence. |
| 1:52–2:05 | Open the dated progress X posts supplied by Nick. Show a shipped change alongside its post and any genuine feedback. If posts are unavailable, finish on the working shared proof. Publish the finished Loom in the tagged X post. | Building in public (25%). Product quality carries the other 25%. [Launch thread](https://x.com/base/status/2118282380683206951) · [Quest](https://www.base.org/stocksmaxxing) |

## Find the actual pack and proof URLs

After the recipient opens the gift, take the matching pack ID from the feed. If other packs were opened in rehearsal, select by recipient and series. These commands show the newest actual pull in a fresh two-profile session.

```sh
app=http://127.0.0.1:8780
curl -fsS "$app/api/feed" | jq '.pulls[] | {packId,to,series,card:.best.cardId}'
pack_id=$(curl -fsS "$app/api/feed" | jq -er '.pulls[0].packId')
card_id=$(curl -fsS "$app/api/pack/$pack_id/cards" | jq -er '.cards[0].id')
echo "$app/share/$pack_id"
echo "$app/#flip/$card_id"
curl -fsS "$app/api/card/$card_id/verify" | jq '{card,roll,match,proofOk:.vrf.proofOk,keyOk:.vrf.keyOk}'
```

For the refund cutaway, use row 30 of the saved test report. Its fork clock advances sixty days. Keep that clock movement out of the interactive recording session. To finish, stop the server with Ctrl-C, then run the cleanup from the repo root.

```sh
cd '/Volumes/Extreme SSD/Projects/grokbot/projects/goral'
sh scripts/fork-down.sh
```

**Delivery from Nick:** a public Loom URL, the entrant’s X post containing it and @buildonbase, and any dated progress/independent usage links shown. The entrant submits the form and retains the receipt. [Handoff](NICK.md)
