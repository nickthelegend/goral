/* Goral web: wallet and contract errors in plain words. Pure (no React), so it is unit-tested.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */

/** Goral's own custom errors (from the contracts' ABIs), in words a collector can act on. */
export const REVERTS: Record<string, string> = {
  SoldOut: "Sold out for now: the vault can't cover five Grails for this pack. It reopens when it's restocked.",
  StalePrice: "The Chainlink price is too old (the market has been closed a while), so sales pause instead of guessing.",
  SeriesPaused: 'This pack series is paused.',
  BadSeries: "That pack series doesn't exist on this deployment.",
  Locked: "It's still sealed: it opens at the time its giver chose.",
  NotEligible: 'This pack is for holders: hold a card of that stock first.',
  Ineligible: "This wallet isn't eligible for that.",
  NotHolder: "That card isn't in this wallet.",
  NotHolding: "This wallet doesn't hold the card that's needed.",
  StillHolds: 'That member still holds the stock, so they keep their place.',
  NotRecipient: 'Only the person it was sent to can open it.',
  BadState: 'That already happened: it was opened, refunded or claimed.',
  NotStuck: "The draw isn't stuck yet; give Chainlink VRF a little longer.",
  SlippageExceeded: 'The price moved below your minimum, so nothing was sold. Get a fresh quote and try again.',
  BadRouter: "That swap route isn't allowed.",
  CardUsedInSet: 'That card already claimed a set bonus.',
  BadSet: "Those cards don't complete that set.",
  InvalidListing: "That listing is gone: it sold or was cancelled.",
  Soulbound: "Badges stay with the wallet that earned them; they can't be sent.",
  Full: 'That circle is full.',
  Closed: "Joining has closed.",
  AlreadyMember: "You're already in.",
  NotMember: "You're not a member.",
  BadEmoji: "That reaction isn't one of the six.",
  BadName: 'Pick a name between 1 and 40 characters.',
};

/** A wallet or contract error as one plain sentence, keeping the original text for anyone who wants it. */
export function friendlyError(err: unknown): { text: string; raw: string | null } {
  const raw = err instanceof Error ? ((err as { shortMessage?: string }).shortMessage ? `${(err as { shortMessage?: string }).shortMessage}\n\n${err.message}` : err.message) : String(err);
  if (/user (rejected|denied)|rejected the request|request rejected/i.test(raw)) return { text: 'You cancelled it in your wallet. Nothing was sent.', raw: null };
  if (/insufficient funds|exceeds balance|ERC20InsufficientBalance|transfer amount exceeds/i.test(raw)) return { text: 'Not enough USDC or ETH in this wallet for that.', raw };
  const name = Object.keys(REVERTS).find((k) => new RegExp(`\\b${k}\\b`).test(raw));
  if (name) return { text: REVERTS[name]!, raw };
  // a short message is already readable; a long one shows its first line and keeps the rest
  return raw.length <= 220 ? { text: raw, raw: null } : { text: (err as { shortMessage?: string }).shortMessage ?? raw.split('\n')[0]!.slice(0, 220), raw };
}
