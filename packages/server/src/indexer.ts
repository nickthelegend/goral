/* An in-memory index of Goral's own events, read incrementally from the deploy block: packs, cards and who holds
 * them, gifts, reactions, clubs and Secret Santa circles. Everything comes from logs of the three contracts, so the
 * feed, the leaderboards and a club's shared binder show exactly what the chain says (nothing is stored off chain).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { getAddress, zeroAddress, type Address, type Hex } from 'viem';
import { circlesAbi, goralAbi, marketAbi, socialAbi } from '@goral/core';
import { deployment, publicClient, type Deployment } from './chain.ts';

export interface PackRow {
  id: number; seriesId: number; payer: Address; to: Address; unlockAt: number; boughtTx: Hex; boughtBlock: number;
  inputs?: number[]; source?: number; stockPrice: bigint; shareMult: bigint; unitsPerX: bigint; state: 0 | 1 | 2 | 3; requestId?: bigint; drawTx?: Hex;
  openedTx?: Hex; openedBlock?: number; random?: Hex; firstCardId?: number; cardIds: number[]; regiftedFrom?: Address;
}
export interface CardRow { id: number; packId: number; slot: number; rarity: number; stockId: number; units: bigint; mintedUnits: bigint; owner: Address; gone?: 'redeemed' | 'sold' | 'traded'; soldFor?: bigint; mintedTx: Hex }
export interface CardGiftRow { cardId: number; from: Address; to: Address; unlockAt: number; state: 'pending' | 'claimed' | 'cancelled'; tx: Hex }
export interface ClubRow { id: number; founder: Address; name: string; motto: string; open: boolean; gate: number; members: Address[]; createdTx: Hex }
export interface CircleRow { id: number; seriesId: number; host: Address; joinUntil: number; name: string; state: 0 | 1 | 2 | 3; members: Address[]; packIds: number[]; dealt?: { givers: Address[]; receivers: Address[]; packIds: number[]; tx: Hex } }

export interface Index {
  listings: Map<number, { seller: Address; price: bigint }>;
  deployment: Deployment;
  head: number;
  packs: Map<number, PackRow>;
  cards: Map<number, CardRow>;
  cardGifts: Map<number, CardGiftRow>;
  reactions: Map<number, number[]>; // packId => counts per emoji
  myReaction: Map<string, number>; // `${wallet}:${packId}` => emoji
  clubs: Map<number, ClubRow>;
  circles: Map<number, CircleRow>;
  requestToPack: Map<string, number>;
}

let idx: Index | null = null;
let syncing: Promise<Index> | null = null;
const STEP = 9_000n;
const lower = (a: Address) => getAddress(a);

function fresh(d: Deployment): Index {
  return { listings: new Map(), deployment: d, head: d.deployBlock - 1, packs: new Map(), cards: new Map(), cardGifts: new Map(), reactions: new Map(), myReaction: new Map(), clubs: new Map(), circles: new Map(), requestToPack: new Map() };
}

/** Brings the index up to the chain head (at most once at a time; callers share the same sync). */
export async function index(): Promise<Index> {
  const d = deployment();
  if (!d) throw new Error('Setup required: Goral is not deployed on this network yet (no deployments file). Run scripts/deploy.ts.');
  if (!idx || idx.deployment.goral !== d.goral) idx = fresh(d);
  // queue behind any sync in flight, then sync again: a caller never gets a head older than when it asked
  const ix = idx;
  const run = (syncing ?? Promise.resolve(ix)).catch(() => ix).then(() => sync(ix));
  syncing = run;
  run.finally(() => { if (syncing === run) syncing = null; }).catch(() => {});
  return run;
}

async function sync(ix: Index): Promise<Index> {
  const pub = publicClient();
  const head = Number(await pub.getBlockNumber({ cacheTime: 0 })); // viem caches the head for 4 s by default
  const d = ix.deployment;
  for (let from = BigInt(ix.head + 1); from <= BigInt(head); from += STEP) {
    const to = from + STEP - 1n > BigInt(head) ? BigInt(head) : from + STEP - 1n;
    const [g, s, c, m] = await Promise.all([
      pub.getContractEvents({ address: d.goral, abi: goralAbi, fromBlock: from, toBlock: to }),
      d.social ? pub.getContractEvents({ address: d.social, abi: socialAbi, fromBlock: from, toBlock: to }) : Promise.resolve([]),
      d.circles ? pub.getContractEvents({ address: d.circles, abi: circlesAbi, fromBlock: from, toBlock: to }) : Promise.resolve([]),
      d.market ? pub.getContractEvents({ address: d.market, abi: marketAbi, fromBlock: from, toBlock: to }) : [],
    ]);
    const all = [...g, ...s, ...c, ...m].sort((a, b) => Number(a.blockNumber! - b.blockNumber!) || (a.logIndex! - b.logIndex!));
    for (const l of all) apply(ix, l as never);
  }
  ix.head = head;
  return ix;
}

type AnyLog = { eventName: string; args: Record<string, unknown>; transactionHash: Hex; blockNumber: bigint; address: Address };

function apply(ix: Index, l: AnyLog) {
  const a = l.args as Record<string, never>;
  const d = ix.deployment;
  const from = getAddress(l.address);
  if (d.market && from === getAddress(d.market)) {
    if (l.eventName === 'Listed') ix.listings.set(Number(a.id), { seller: lower(a.seller), price: a.price });
    if (l.eventName === 'Closed') ix.listings.delete(Number(a.id));
    return;
  }
  if (from === getAddress(d.goral)) {
    switch (l.eventName) {
      case 'TradeStarted': {
        const id = Number(a.packId);
        const inputs = (a.inputs as readonly bigint[]).map(Number);
        const first = ix.packs.get(ix.cards.get(inputs[0]!)!.packId)!;
        ix.packs.set(id, { id, inputs, seriesId: first.seriesId, shareMult: first.shareMult, stockPrice: first.stockPrice, unitsPerX: first.unitsPerX, payer: lower(a.holder), to: lower(a.holder), state: 0,
          boughtTx: l.transactionHash, boughtBlock: Number(l.blockNumber), cardIds: [], unlockAt: 0 });
        for (const cid of inputs) ix.cards.get(cid)!.gone = 'traded';
        break;
      }
      case 'TradeSelected': {
        const p = ix.packs.get(Number(a.packId))!;
        p.source = Number(a.source);
        const src = ix.packs.get(ix.cards.get(p.source)!.packId)!;
        Object.assign(p, { seriesId: src.seriesId, shareMult: src.shareMult, unitsPerX: src.unitsPerX, stockPrice: src.stockPrice });
        break;
      }
      case 'PackBought': {
        const id = Number(a.packId);
        ix.packs.set(id, { id, seriesId: Number(a.seriesId), payer: lower(a.payer), to: lower(a.to), unlockAt: Number(a.unlockAt), boughtTx: l.transactionHash, boughtBlock: Number(l.blockNumber), stockPrice: a.stockPrice, shareMult: a.shareMult, unitsPerX: a.unitsPerX, state: 0, cardIds: [] });
        break;
      }
      case 'DrawRequested': {
        const p = ix.packs.get(Number(a.packId));
        if (p) { p.state = 1; p.requestId = a.requestId; p.drawTx = l.transactionHash; ix.requestToPack.set(String(a.requestId), p.id); }
        break;
      }
      case 'PackOpened': {
        const p = ix.packs.get(Number(a.packId));
        if (p) { p.state = 2; p.openedTx = l.transactionHash; p.openedBlock = Number(l.blockNumber); p.random = a.random; p.firstCardId = Number(a.firstCardId); }
        break;
      }
      case 'PackRefunded': {
        const p = ix.packs.get(Number(a.packId));
        if (p) {
          p.state = 3;
          for (const id of p.inputs ?? []) delete ix.cards.get(id)!.gone;
        }
        break;
      }
      case 'Regifted': {
        const p = ix.packs.get(Number(a.packId));
        if (p) { p.regiftedFrom = lower(a.from); p.to = lower(a.to); }
        break;
      }
      case 'CardMinted': {
        const id = Number(a.cardId);
        // the mint's Transfer comes just before this event, so the owner is the pack's recipient
        ix.cards.set(id, { id, packId: Number(a.packId), slot: Number(a.slot), rarity: Number(a.rarity), stockId: Number(a.stockId), units: a.units, mintedUnits: a.units, owner: ix.packs.get(Number(a.packId))?.to ?? zeroAddress, mintedTx: l.transactionHash });
        ix.packs.get(Number(a.packId))?.cardIds.push(id);
        break;
      }
      case 'Transfer': {
        const c = ix.cards.get(Number(a.tokenId));
        if (c) c.owner = lower(a.to);
        break;
      }
      case 'Redeemed': {
        const c = ix.cards.get(Number(a.cardId));
        if (c) c.gone = 'redeemed';
        break;
      }
      case 'Sold': {
        const c = ix.cards.get(Number(a.cardId));
        if (c) { c.gone = 'sold'; c.soldFor = a.usdcOut; }
        break;
      }
      case 'SetClaimed': {
        const ids = a.cardIds as unknown as bigint[];
        const bonus = a.bonusUnits as unknown as bigint[];
        ids.forEach((cid, i) => { const c = ix.cards.get(Number(cid)); if (c) c.units += bonus[i]!; });
        break;
      }
      case 'CardGifted':
        ix.cardGifts.set(Number(a.cardId), { cardId: Number(a.cardId), from: lower(a.from), to: lower(a.to), unlockAt: Number(a.unlockAt), state: 'pending', tx: l.transactionHash });
        break;
      case 'CardGiftClaimed': {
        const g = ix.cardGifts.get(Number(a.cardId));
        if (g) g.state = 'claimed';
        break;
      }
      case 'CardGiftCancelled': {
        const g = ix.cardGifts.get(Number(a.cardId));
        if (g) g.state = 'cancelled';
        break;
      }
    }
    return;
  }
  if (d.social && from === getAddress(d.social)) {
    switch (l.eventName) {
      case 'ClubCreated':
        ix.clubs.set(Number(a.clubId), { id: Number(a.clubId), founder: lower(a.founder), name: String(a.name), motto: String(a.motto), open: Boolean(a.open), gate: Number(a.gate), members: [], createdTx: l.transactionHash });
        break;
      case 'ClubOpen': {
        const c = ix.clubs.get(Number(a.clubId));
        if (c) c.open = Boolean(a.open);
        break;
      }
      case 'Joined': {
        const c = ix.clubs.get(Number(a.clubId));
        if (c && !c.members.includes(lower(a.who))) c.members.push(lower(a.who));
        break;
      }
      case 'Left': {
        const c = ix.clubs.get(Number(a.clubId));
        if (c) c.members = c.members.filter((m) => m !== lower(a.who));
        break;
      }
      case 'Reacted': {
        const pid = Number(a.packId);
        const counts = ix.reactions.get(pid) ?? [0, 0, 0, 0, 0, 0];
        counts[Number(a.emoji)]! += a.on ? 1 : -1;
        ix.reactions.set(pid, counts);
        const key = `${lower(a.who)}:${pid}`;
        if (a.on) ix.myReaction.set(key, Number(a.emoji));
        else if (ix.myReaction.get(key) === Number(a.emoji)) ix.myReaction.delete(key);
        break;
      }
    }
    return;
  }
  if (d.circles && from === getAddress(d.circles)) {
    switch (l.eventName) {
      case 'CircleCreated':
        ix.circles.set(Number(a.circleId), { id: Number(a.circleId), seriesId: Number(a.seriesId), host: lower(a.host), joinUntil: Number(a.joinUntil), name: String(a.name), state: 0, members: [], packIds: [] });
        break;
      case 'CircleJoined': {
        const c = ix.circles.get(Number(a.circleId));
        if (c) { c.members.push(lower(a.member)); c.packIds.push(Number(a.packId)); }
        break;
      }
      case 'CircleDrawRequested': {
        const c = ix.circles.get(Number(a.circleId));
        if (c) c.state = 1;
        break;
      }
      case 'CircleDealt': {
        const c = ix.circles.get(Number(a.circleId));
        if (c) { c.state = 2; c.dealt = { givers: (a.givers as unknown as Address[]).map(lower), receivers: (a.receivers as unknown as Address[]).map(lower), packIds: (a.packIds as unknown as bigint[]).map(Number), tx: l.transactionHash }; }
        break;
      }
      case 'CircleCancelled': {
        const c = ix.circles.get(Number(a.circleId));
        if (c) c.state = 3;
        break;
      }
    }
  }
}
