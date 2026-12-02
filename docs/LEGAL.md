# Goral: odds, legal and geofence notes

Goral sells random packs with a cash-value prize (tokenized stock). In many places that is gambling, and Coinbase's
tokenized stocks are themselves not offered to US persons. This page says what Goral does about it. It is not legal
advice; a real launch needs a lawyer in each market.

## Odds disclosure (what every buyer sees)
- The full odds table per series, on the Odds sheet and from `goral_odds` / `pack_odds`: each rarity's chance (1 in N),
  multiplier, dollar value and stock units per card.
- **Expected value per card, published on chain:** Foil 92.13%, Starter 92.07%, holders-only packs 97.05% of the price
  paid for it. On average a buyer gets back less than they pay. The rip screen, the odds sheet, the landing and the
  agent all say so.
- **Odds can't change.** `createSeries` stores the weights and multipliers with an `oddsHash`; the contract has no
  setter. Owner powers are pause/resume, restock and withdrawing only what isn't owed to cards.
- **Every card can be re-derived** from Chainlink VRF's request and fulfillment, proof included (the Flip tab).
- **Selling is not a guaranteed buy-back.** Instant sell routes the card's stock through KyberSwap at the market; the
  user sees the quote and the minimum the contract enforces before signing. Goral never promises a price.
- **The agent** is told never to encourage chasing losses, to say a pack is entertainment and not an investment, and to
  suggest a break when someone sounds like they are chasing.

## Who can buy
Rips, sealed gifts, Secret Santa joins, instant sells (in the web, over x402, and the agent's gift) need:
1. **A permitted country.** Hosted sales use only the selected edge country header. The default is Cloudflare. Set `GORAL_COUNTRY_EDGE=vercel` for Vercel. Restrict direct access to the origin and configure the edge to overwrite its country header. Mainnet and `GORAL_REQUIRE_COUNTRY=1` refuse unknown locations. The fork supports local test headers.
2. **The buyer's own statement:** 18 or older, not a US person, and buying random packs is allowed where they live
   (header `x-goral-attest: adult-not-us-allowed`, asked once in the web).

The web enforces this policy before a paid rip, gift rip, market listing or purchase, trade-up and sell quote. The agent checks the originating request before a paid gift. Contracts are permissionless. A public trading rollout needs its own jurisdiction and issuer-policy review.

Reads (packs, odds, binders, verification, the community feed) stay open everywhere.

### Gifts
A sealed pack is bought by the giver, who confirms the statement for themselves. The recipient rips it, and the web asks
the recipient for the same statement before their first rip. A gift nobody rips refunds its giver 60 days after it
unlocks. A Secret Santa circle is a set of sealed packs, one per member; each member pays for their own and confirms
the statement.

### Clubs and holder perks
A holders' club and a holders-only pack check card ownership on chain (`cardsOfStock`), never a wallet's other assets.
They grant no rights in the underlying company; the perk is better published odds on a Goral pack.

### Blocked by default
`packages/server/src/geo.ts`, `DEFAULT_BLOCKED`. Add more with `GORAL_BLOCKED_COUNTRIES`.

| Countries | Why |
|---|---|
| US, PR, GU, VI, AS, MP, UM | Base Stocks Maxxing excludes projects that enable trading for US users; Coinbase's tokenized stocks are not offered to US persons. |
| BE, NL | Paid loot boxes with prizes of value have been treated as gambling there. |
| GB, FR, IT, ES, AU, CA, SG, KR, CN | Gambling or prize-promotion rules that a paid random pack with a cash-value prize may fall under; blocked until reviewed. |
| IR, KP, CU, SY, RU | Sanctions (OFAC and others). |

This list is conservative on purpose. It can be narrowed only after a market-by-market review.

## Securities
- Cards hold Coinbase tokenized stock, which gives economic exposure only: no voting or other shareholder rights. The
  card metadata and the web say so.
- Goral doesn't claim any relationship with, or endorsement by, Coinbase, Base, Chainlink, BaseStonk or any company
  whose stock or logo appears; logos only identify the stock (from Coinbase's public registry). The footer says so.
  Generated art carries no logos; the app lays the registry logo on top (assets/CREDITS.md).

## Hackathon rule fit (Base Stocks Maxxing Official Rules)
- §4/§5: entrants 18+, no US-user trading: the geo gate and the statement above.
- §6 "comply with all applicable laws … gaming": the geofence and the odds disclosure above.
- §6 no implied endorsement / no shareholder rights: as above.
- §13 no traction manipulation: no rips between our own wallets on mainnet will be counted or reported.
