/* Everything the app reads from Base: packs with live Chainlink quotes and odds, a wallet's binder and gifts, the
 * community feed with reactions, leaderboards, clubs with shared binders, Secret Santa circles, and "flip any card",
 * which re-checks the Chainlink VRF proof and re-derives a card's rarity from public data only.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { decodeEventLog, decodeFunctionData, getAddress, parseAbiItem, type Address, type Hex } from 'viem';
import { CHAINLINK_EQUITY_FEEDS, RARITY, STOCKS, USDC, badgesAbi, actualSeed, goralAbi, keyHashOf, randomWord, rarityOf, rollRanges, slotRoll, socialAbi, toHex32, verifyProof, vrfCoordinatorAbi, type VrfProof } from '@goral/core';
import { deployment, publicClient, type Deployment } from './chain.ts';
import { index, type CardRow, type PackRow } from './indexer.ts';
import { kyberBuild, kyberRoute } from './kyber.ts';
import { basename } from './names.ts';

export class SetupRequired extends Error {
  code = 'setup_required';
}

export function dep(): Deployment {
  const d = deployment();
  if (!d) throw new SetupRequired('Setup required: Goral is not deployed on this network yet (no deployments file). Run scripts/deploy.ts.');
  return d;
}

const read = <T>(functionName: string, args: unknown[] = []) =>
  publicClient().readContract({ address: dep().goral, abi: goralAbi, functionName: functionName as never, args: args as never }) as Promise<T>;

const UNITS = 1e8;
const usd6 = (x: bigint) => Number(x) / 1e6;
const roundAbi = [
  parseAbiItem('function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)'),
  parseAbiItem('function getRoundData(uint80) view returns (uint80,int256,uint256,uint256,uint80)'),
  parseAbiItem('function description() view returns (string)'),
];

export interface StockOnChain { token: Address; feed: Address; sector: number; listed: boolean; symbol: string }
export interface SeriesOnChain { stockId: number; cards: number; live: boolean; price: bigint; weights: readonly number[]; multBps: readonly number[]; oddsHash: Hex; name: string }

// ------------------------------------------------------------------ Chainlink prices

const priceCache = new Map<string, { at: number; v: { price: number; updatedAt: number } }>();
/** The live Chainlink answer for a feed (8 decimals), cached 30 s. */
export async function feedPrice(feed: Address) {
  const hit = priceCache.get(feed);
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  const r = await publicClient().readContract({ address: feed, abi: roundAbi, functionName: 'latestRoundData' });
  const v = { price: Number(r[1]) / 1e8, updatedAt: Number(r[3]) };
  priceCache.set(feed, { at: Date.now(), v });
  return v;
}

/** Every Chainlink equity feed on Base with its live answer. Never a made-up price: a failing read says so. */
export async function equityFeeds() {
  return Promise.all(CHAINLINK_EQUITY_FEEDS.map(async (f) => {
    try {
      const p = await feedPrice(f.feed);
      return { ...f, price: p.price, updatedAt: p.updatedAt, inGoral: STOCKS.some((s) => s.key === f.key) };
    } catch (e) {
      return { ...f, price: null, updatedAt: null, inGoral: STOCKS.some((s) => s.key === f.key), error: (e as Error).message.split('\n')[0] };
    }
  }));
}

const historyCache = new Map<string, { at: number; v: { stock: string; feed: Address; points: { t: number; p: number }[] } }>();
/** The last `n` Chainlink rounds of a stock's feed, oldest first, inside the feed's current phase. Cached 2 min. */
export async function priceHistory(key: string, n = 60) {
  const st = STOCKS.find((x) => x.key === key);
  if (!st) return null;
  const hit = historyCache.get(key);
  if (hit && Date.now() - hit.at < 120_000) return hit.v;
  const pub = publicClient();
  const latest = await pub.readContract({ address: st.feed, abi: roundAbi, functionName: 'latestRoundData' });
  const id = latest[0];
  const phaseStart = (id >> 64n) << 64n;
  const ids: bigint[] = [];
  for (let k = 1n; k < BigInt(n) && id - k > phaseStart; k++) ids.push(id - k);
  const rounds = await Promise.all(ids.map((r) => pub.readContract({ address: st.feed, abi: roundAbi, functionName: 'getRoundData', args: [r] }).catch(() => null)));
  const points = [latest, ...rounds]
    .filter((r): r is NonNullable<typeof r> => !!r && r[1] > 0n && r[3] > 0n)
    .map((r) => ({ t: Number(r[3]), p: Number(r[1]) / 1e8 }))
    .sort((a, b) => a.t - b.t);
  const v = { stock: key, feed: st.feed, points };
  historyCache.set(key, { at: Date.now(), v });
  return v;
}

// ------------------------------------------------------------------ packs

export async function packs() {
  const d = dep();
  const [count, block] = await Promise.all([read<bigint>('seriesCount'), publicClient().getBlock()]);
  const n = Number(count);
  const out = [];
  for (let id = 0; id < n; id++) {
    const [s, q, ev, gate, limit] = await Promise.all([
      read<SeriesOnChain>('series', [id]),
      read<readonly [bigint, bigint, bigint, bigint, bigint, boolean]>('quote', [id]).catch(() => null),
      read<bigint>('expectedValueBps', [id]),
      read<number>('seriesGate', [id]),
      d.market ? read<readonly [bigint, bigint, number, number]>('drops', [id]) : null,
    ]);
    const st = await read<StockOnChain>('stock', [s.stockId]);
    const meta = STOCKS.find((x) => x.key === st.symbol);
    const fp = await feedPrice(st.feed).catch(() => null);
    const cardUsd = usd6(s.price) / s.cards;
    const unitsPerX = q?.[2] ?? 0n;
    out.push({
      id, drop: limit && limit[2] ? { chainTime: Number(block.timestamp), observedAt: Date.now(), startsAt: Number(limit[0]), endsAt: Number(limit[1]), cap: limit[2], issued: limit[3] } : null, name: s.name, live: s.live, holdersOnly: gate > 0 ? STOCKS[gate - 1]?.key ?? null : null,
      stock: { key: st.symbol, symbol: meta?.symbol ?? st.symbol, name: meta?.name ?? st.symbol, token: st.token, feed: st.feed, priceUsd: fp?.price ?? null, priceUpdatedAt: fp?.updatedAt ?? null, color: meta?.color ?? '#ffffff' },
      cards: s.cards, priceUsd: usd6(s.price), evBps: Number(ev), oddsHash: s.oddsHash,
      rarities: RARITY.map((name, i) => ({ name, weight: s.weights[i]!, oneIn: Math.round(1e6 / s.weights[i]!), mult: s.multBps[i]! / 10_000, cardUsd: cardUsd * (s.multBps[i]! / 10_000), units: Number((unitsPerX * BigInt(s.multBps[i]!)) / 10_000n) / UNITS })),
      reserve: q ? { freeUnits: Number(q[4]) / UNITS, lockedPerPackUnits: Number(q[3]) / UNITS, packsCovered: q[3] > 0n ? Number(q[4] / q[3]) : 0, canBuy: q[5] } : { freeUnits: 0, lockedPerPackUnits: 0, packsCovered: 0, canBuy: false, error: 'The Chainlink price is stale or the feed is unreadable: sales pause until it updates' },
      goral: d.goral,
    });
  }
  return out;
}

// ------------------------------------------------------------------ cards and binders

const seriesCache = new Map<number, SeriesOnChain>();
async function seriesOf(id: number) {
  if (!seriesCache.has(id)) seriesCache.set(id, await read<SeriesOnChain>('series', [id]));
  return seriesCache.get(id)!;
}

function valueAtMint(c: CardRow, p: PackRow) {
  return (Number(c.mintedUnits) / UNITS) * (Number(p.shareMult) / 1e18) * (Number(p.stockPrice) / 1e8);
}

const multiplierAbi = [parseAbiItem('function multiplier() view returns (uint256)')];

async function cardView(c: CardRow, p: PackRow) {
  const s = await seriesOf(p.seriesId);
  const meta = STOCKS[c.stockId];
  const [live, multiplier] = meta ? await Promise.all([
    feedPrice(meta.feed).catch(() => null),
    publicClient().readContract({ address: meta.token, abi: multiplierAbi, functionName: 'multiplier' }).catch(() => null),
  ]) : [null, null];
  const shares = multiplier === null ? null : (Number(c.units) / UNITS) * (Number(multiplier) / 1e18);
  return {
    id: c.id, owner: c.owner, packId: c.packId, slot: c.slot, rarity: c.rarity, rarityName: RARITY[c.rarity], mult: s.multBps[c.rarity]! / 10_000,
    stock: { key: meta?.key ?? '?', symbol: meta?.symbol ?? '?', name: meta?.name ?? '?', token: meta?.token, color: meta?.color, feed: meta?.feed },
    nextUnits: c.rarity < RARITY.length - 1 ? Number(p.unitsPerX * BigInt(s.multBps[c.rarity + 1]!) / 10_000n) / UNITS : null,
    units: Number(c.units) / UNITS, unitsRaw: c.units.toString(), shares,
    pulledAtUsd: valueAtMint(c, p),
    valueUsd: live && shares !== null ? shares * live.price : null, priceUpdatedAt: live?.updatedAt ?? null,
    seriesId: p.seriesId, seriesName: s.name, mintedTx: c.mintedTx, gone: c.gone ?? null,
  };
}

export async function card(id: number) {
  const ix = await index();
  const c = ix.cards.get(id);
  if (!c) return null;
  const v = await cardView(c, ix.packs.get(c.packId)!);
  const setUsed = await read<{ setUsed: boolean }>('card', [id]).then((x) => x.setUsed).catch(() => false);
  return { ...v, setUsed, gift: ix.cardGifts.get(id)?.state === 'pending' ? ix.cardGifts.get(id) : null };
}

async function cardsOf(owners: Address[]) {
  const ix = await index();
  const set = new Set(owners.map((o) => getAddress(o)));
  const rows = [...ix.cards.values()].filter((c) => !c.gone && set.has(c.owner));
  return Promise.all(rows.map((c) => cardView(c, ix.packs.get(c.packId)!)));
}

export async function binder(owner: Address) {
  const d = dep();
  const o = getAddress(owner);
  const cards = (await cardsOf([o])).sort((a, b) => b.rarity - a.rarity || (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  const setUsed = await Promise.all(cards.map((c) => read<{ setUsed: boolean }>('card', [c.id]).then((x) => x.setUsed).catch(() => false)));
  const badges = d.badges ? await Promise.all([0, 1, 2].map((tier) => publicClient().readContract({
    address: d.badges!, abi: badgesAbi, functionName: 'earned', args: [o, tier],
  }))) : null;
  const ix = await index();
  const pending = [...ix.packs.values()].filter((p) => p.inputs && p.to === o && p.state === 1);
  const timeout = pending.length ? await read<bigint>('stuckAfter') : 0n;
  const pendingTrades = await Promise.all(pending.map(async (trade) => {
    const block = await publicClient().getBlock({ blockNumber: BigInt(trade.boughtBlock) });
    return { id: trade.id, unlockAt: Number(block.timestamp + timeout) };
  }));
  return { badges, pendingTrades, owner: o, goral: d.goral, cards: cards.map((c, i) => ({ ...c, setUsed: setUsed[i] })), totalUsd: cards.reduce((a, c) => a + (c.valueUsd ?? 0), 0), name: (await basename(o).catch(() => null))?.name ?? null };
}

export async function market() {
  const ix = await index();
  if (!ix.deployment.market) throw new SetupRequired('Setup required: deploy the Goral card market.');
  const listings = await Promise.all([...ix.listings].map(async ([id, listing]) => {
    const c = ix.cards.get(id)!;
    return { card: await cardView(c, ix.packs.get(c.packId)!), seller: listing.seller, price: listing.price.toString() };
  }));
  listings.sort((a, b) => BigInt(a.price) < BigInt(b.price) ? -1 : BigInt(a.price) > BigInt(b.price) ? 1 : a.card.id - b.card.id);
  return { listings, floors: RARITY.map((rarity, i) => ({ rarity, price: listings.find((l) => l.card.rarity === i)?.price ?? null })) };
}

/** Sealed packs and time-locked cards addressed to a wallet, and what it has sent. */
export async function gifts(who: Address) {
  const ix = await index();
  const w = getAddress(who);
  const now = Math.floor(Date.now() / 1000);
  const packRow = async (p: PackRow) => ({
    packId: p.id, series: (await seriesOf(p.seriesId)).name, seriesId: p.seriesId, from: p.payer, fromName: (await basename(p.payer).catch(() => null))?.name ?? null,
    to: p.to, toName: (await basename(p.to).catch(() => null))?.name ?? null, unlockAt: p.unlockAt, unlocked: p.unlockAt <= now, state: p.state, boughtTx: p.boughtTx,
    viaCircle: !!ix.deployment.circles && getAddress(p.payer) === getAddress(ix.deployment.circles),
  });
  const packs = [...ix.packs.values()];
  const inbox = await Promise.all(packs.filter((p) => p.to === w && p.payer !== w && (p.state === 0 || p.state === 1)).map(packRow));
  const sent = await Promise.all(packs.filter((p) => p.payer === w && p.to !== w).map(packRow));
  const cardGifts = [...ix.cardGifts.values()];
  const cardView2 = async (cid: number) => { const c = ix.cards.get(cid)!; return cardView(c, ix.packs.get(c.packId)!); };
  return {
    wallet: w,
    sealedPacks: inbox,
    sentPacks: sent,
    cardsIn: await Promise.all(cardGifts.filter((g) => g.to === w && g.state === 'pending').map(async (g) => ({ ...g, unlocked: g.unlockAt <= now, card: await cardView2(g.cardId) }))),
    cardsOut: await Promise.all(cardGifts.filter((g) => g.from === w).map(async (g) => ({ ...g, card: await cardView2(g.cardId) }))),
  };
}

// ------------------------------------------------------------------ Flip: the Chainlink VRF proof, re-checked

/** Re-derives a card from public data: the coordinator's RandomWordsRequested event (preSeed, block), the
 * fulfillment transaction's VRF proof (checked here with VRF.sol's math), the output, the word, the roll. */
export async function verifyCard(id: number) {
  const d = dep();
  const ix = await index();
  const c = ix.cards.get(id);
  if (!c) throw new Error(`Card #${id} does not exist on this deployment`);
  const p = ix.packs.get(c.packId)!;
  if (!p.requestId || !p.drawTx || !p.openedTx) throw new Error('This pack has not been drawn yet');
  const s = await seriesOf(p.seriesId);
  const pub = publicClient();
  const drawReceipt = await pub.getTransactionReceipt({ hash: p.drawTx });
  const reqLog = drawReceipt.logs.find((l) => {
    if (getAddress(l.address) !== getAddress(d.vrf.coordinator)) return false;
    try {
      const ev = decodeEventLog({ abi: vrfCoordinatorAbi, data: l.data, topics: l.topics as never });
      return ev.eventName === 'RandomWordsRequested' && ev.args.requestId === p.requestId && getAddress(ev.args.sender) === getAddress(d.goral);
    } catch { return false; }
  });
  if (!reqLog) throw new Error('RandomWordsRequested not found in the draw transaction');
  const req = decodeEventLog({ abi: vrfCoordinatorAbi, data: reqLog.data, topics: reqLog.topics as never }) as unknown as { eventName: string; args: { requestId: bigint; preSeed: bigint; keyHash: Hex } };
  const blockHash = (await pub.getBlock({ blockNumber: drawReceipt.blockNumber })).hash as Hex;
  const seed = actualSeed(req.args.preSeed, blockHash);
  // the coordinator's own record of the output
  const fulRcpt = await pub.getTransactionReceipt({ hash: p.openedTx });
  const fulLog = fulRcpt.logs.map((l) => { try { return getAddress(l.address) === getAddress(d.vrf.coordinator) ? decodeEventLog({ abi: vrfCoordinatorAbi, data: l.data, topics: l.topics as never }) : null; } catch { return null; } }).find((e) => e?.eventName === 'RandomWordsFulfilled' && e.args.requestId === p.requestId) as { args: { outputSeed: bigint; success: boolean } } | undefined;
  // the proof itself, when the fulfillment called the coordinator directly: checked again here with VRF.sol's math
  let proof: VrfProof | null = null;
  try {
    const fulfilTx = await pub.getTransaction({ hash: p.openedTx });
    proof = (decodeFunctionData({ abi: vrfCoordinatorAbi, data: fulfilTx.input }).args as unknown as [VrfProof])[0];
  } catch {
    proof = null;
  }
  const v = proof ? verifyProof(proof, seed) : { ok: false, output: fulLog?.args.outputSeed ?? 0n, why: 'The fulfillment did not call the coordinator directly, so the proof is not in its calldata; the coordinator verified it on chain (RandomWordsFulfilled).' };
  const outputMatchesEvent = fulLog ? v.output === fulLog.args.outputSeed : false;
  const word = randomWord(v.output, 0);
  const recomputed = toHex32(word);
  const roll = slotRoll(recomputed, c.slot);
  const weight = p.inputs ? Number(await read<number>('INPUT_WEIGHT')) : 0;
  const source = p.inputs ? p.inputs[Math.floor(roll / weight)] : undefined;
  const input = source === undefined ? undefined : ix.cards.get(source);
  const rarity = input ? input.rarity + 1 : rarityOf(s.weights, roll);
  const origin = input && ix.packs.get(input.packId);
  const predictedUnits = origin ? origin.unitsPerX * BigInt(s.multBps[rarity]!) / 10_000n : null;
  const sourceMatches = !p.inputs || (!!input && source === p.source && input.stockId === c.stockId &&
    origin?.seriesId === p.seriesId && c.mintedUnits === predictedUnits);
  const trade = p.inputs ? { inputs: p.inputs, weight, selected: source, stock: STOCKS[c.stockId]?.symbol, units: predictedUnits?.toString() } : null;
  const ranges = rollRanges(s.weights);
  const keyOk = (proof ? keyHashOf(proof.pk) === req.args.keyHash : true) && req.args.keyHash === d.vrf.keyHash;
  return {
    trade, card: id, pack: c.packId, slot: c.slot, series: s.name, oddsHash: s.oddsHash,
    vrf: {
      coordinator: d.vrf.coordinator, keyHash: req.args.keyHash, forkKey: d.vrf.forkKey, requestId: req.args.requestId.toString(), preSeed: req.args.preSeed.toString(),
      requestBlock: Number(drawReceipt.blockNumber), blockHash, actualSeed: toHex32(seed), gamma: proof ? proof.gamma.map((x) => toHex32(x)) : null, proofOk: v.ok, proofWhy: v.why ?? null,
      output: toHex32(v.output), outputMatchesEvent, requestTx: p.drawTx, fulfilTx: p.openedTx, keyOk,
    },
    recomputedRandom: recomputed, storedRandom: p.random, roll,
    table: RARITY.map((name, i) => ({ name, from: ranges[i]!.from, to: ranges[i]!.to, mult: s.multBps[i]! / 10_000 })),
    derived: { rarity, name: RARITY[rarity] }, onChain: { rarity: c.rarity, name: RARITY[c.rarity] },
    match: req.args.requestId === p.requestId && fulLog?.args.success === true && outputMatchesEvent && (!proof || v.ok) && sourceMatches && keyOk && recomputed === p.random && rarity === c.rarity,
  };
}

// ------------------------------------------------------------------ feed, reactions, leaderboards

export const EMOJI = ['🔥', '🚀', '💎', '💀', '🤡', '🐐'];

async function pullRow(p: PackRow, viewer?: Address) {
  const ix = await index();
  const cards = p.cardIds.map((id) => ix.cards.get(id)!).filter(Boolean);
  const best = cards.reduce<CardRow | null>((a, c) => (!a || c.rarity > a.rarity ? c : a), null);
  const s = await seriesOf(p.seriesId);
  const totalAtPull = cards.reduce((a, c) => a + valueAtMint(c, p), 0);
  return {
    packId: p.id, series: s.name, to: p.to, name: (await basename(p.to).catch(() => null))?.name ?? null,
    best: best ? { cardId: best.id, rarity: best.rarity, name: RARITY[best.rarity], stock: STOCKS[best.stockId]?.key ?? '?', mult: s.multBps[best.rarity]! / 10_000 } : null,
    cards: cards.map((c) => ({ id: c.id, rarity: c.rarity })), valueAtPullUsd: totalAtPull, priceUsd: p.inputs ? 0 : usd6((await seriesOf(p.seriesId)).price),
    reactions: ix.reactions.get(p.id) ?? [0, 0, 0, 0, 0, 0], mine: viewer ? ix.myReaction.get(`${getAddress(viewer)}:${p.id}`) ?? null : null,
    gift: p.payer !== p.to, tx: p.openedTx, block: p.openedBlock,
  };
}

/** The community feed: every opened pack, newest first, with on-chain reactions. */
export async function feed(limit = 20, viewer?: Address) {
  const ix = await index();
  const opened = [...ix.packs.values()].filter((p) => !p.inputs && p.state === 2).sort((a, b) => (b.openedBlock ?? 0) - (a.openedBlock ?? 0)).slice(0, limit);
  return Promise.all(opened.map((p) => pullRow(p, viewer)));
}

export async function leaderboards() {
  const ix = await index();
  const opened = [...ix.packs.values()].filter((p) => !p.inputs && p.state === 2);
  const rows = await Promise.all(opened.map((p) => pullRow(p)));
  const topPulls = [...rows].sort((a, b) => (b.best?.mult ?? 0) - (a.best?.mult ?? 0) || b.valueAtPullUsd - a.valueAtPullUsd).slice(0, 10);
  const mostLoved = [...rows].map((r) => ({ ...r, score: r.reactions.reduce((a, b) => a + b, 0) })).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 10);
  const holders = [...new Set([...ix.cards.values()].filter((c) => !c.gone).map((c) => c.owner))].filter((o) => o !== getAddress(ix.deployment.goral) && (!ix.deployment.market || o !== getAddress(ix.deployment.market)));
  const binders = await Promise.all(holders.map(async (o) => {
    const cs = await cardsOf([o]);
    return { owner: o, name: (await basename(o).catch(() => null))?.name ?? null, cards: cs.length, valueUsd: cs.reduce((a, c) => a + (c.valueUsd ?? 0), 0), best: Math.max(...cs.map((c) => c.rarity)) };
  }));
  const rippers = new Map<string, number>();
  for (const p of opened) rippers.set(p.to, (rippers.get(p.to) ?? 0) + 1);
  return {
    topPulls,
    topBinders: binders.sort((a, b) => b.valueUsd - a.valueUsd).slice(0, 10),
    mostRipped: await Promise.all([...rippers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(async ([o, n]) => ({ owner: o, name: (await basename(o as Address).catch(() => null))?.name ?? null, packs: n }))),
    mostLoved,
  };
}

// ------------------------------------------------------------------ clubs and circles

export async function clubs() {
  const ix = await index();
  return Promise.all([...ix.clubs.values()].map(async (c) => {
    const cs = await cardsOf(c.members);
    return { id: c.id, name: c.name, motto: c.motto, open: c.open, gate: c.gate ? STOCKS[c.gate - 1]?.key ?? null : null, founder: c.founder, members: c.members.length, cards: cs.length, valueUsd: cs.reduce((a, x) => a + (x.valueUsd ?? 0), 0) };
  }));
}

/** A club: members (with whether each still meets the holding rule), the shared binder and the club's own ranking. */
export async function club(id: number) {
  const ix = await index();
  const c = ix.clubs.get(id);
  if (!c) return null;
  const d = dep();
  const eligible = await Promise.all(c.members.map((m) => publicClient().readContract({ address: d.social, abi: socialAbi, functionName: 'eligible', args: [BigInt(id), m] }).catch(() => true)));
  const cs = (await cardsOf(c.members)).sort((a, b) => b.rarity - a.rarity || (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  const members = await Promise.all(c.members.map(async (m, i) => {
    const mine = cs.filter((x) => x.owner === m);
    return { address: m, name: (await basename(m).catch(() => null))?.name ?? null, eligible: eligible[i], cards: mine.length, valueUsd: mine.reduce((a, x) => a + (x.valueUsd ?? 0), 0) };
  }));
  return { ...c, gate: c.gate ? STOCKS[c.gate - 1]?.key ?? null : null, members: members.sort((a, b) => b.valueUsd - a.valueUsd), binder: cs, totalUsd: cs.reduce((a, x) => a + (x.valueUsd ?? 0), 0) };
}

export async function circles() {
  const ix = await index();
  const now = Math.floor(Date.now() / 1000);
  return Promise.all([...ix.circles.values()].map(async (c) => ({
    ...c, series: (await seriesOf(c.seriesId)).name, priceUsd: usd6((await seriesOf(c.seriesId)).price), joinOpen: c.state === 0 && now < c.joinUntil,
    memberNames: await Promise.all(c.members.map(async (m) => (await basename(m).catch(() => null))?.name ?? null)),
  })));
}

// ------------------------------------------------------------------ sell

/** A KyberSwap route for a card's stock into USDC, built for Goral.sellCard: Goral calls the router (sender) and
 * receives the USDC (recipient), then pays the holder at least `minUsdcOut`. On a fork the route is quoted against
 * mainnet's head while the fork's pools lag behind it, so the default tolerance there is 5% (1% on mainnet). */
export async function sellQuote(cardId: number, slippageBps = deployment()?.network === 'fork' ? 500 : 100) {
  const d = dep();
  const ix = await index();
  const c = ix.cards.get(cardId);
  if (!c || c.gone) throw new Error(`Card #${cardId} can't be sold (it does not exist or was already redeemed or sold)`);
  const st = STOCKS[c.stockId];
  if (!st) throw new Error('Unknown stock');
  const route = await kyberRoute(st.token, USDC, c.units);
  const built = await kyberBuild(route, d.goral, slippageBps, d.goral);
  const quoted = BigInt(route.routeSummary.amountOut);
  const minOut = (quoted * BigInt(10_000 - slippageBps)) / 10_000n;
  return { cardId, stock: st.key, units: Number(c.units) / UNITS, router: built.routerAddress, data: built.data, quotedUsdc: Number(quoted) / 1e6, minUsdcOut: minOut.toString(), minUsd: Number(minOut) / 1e6, slippageBps, quotedAt: Date.now() };
}

/** The cards a pack minted (empty while VRF has not answered). */
export async function packCards(packId: number) {
  const ix = await index();
  const p = ix.packs.get(packId);
  if (!p) return { packId, state: -1, cards: [] };
  const s = await seriesOf(p.seriesId);
  if (p.state !== 2) return { packId, state: p.state, requestId: p.requestId?.toString() ?? null, cards: [] };
  const cards = p.cardIds.map((id) => {
    const c = ix.cards.get(id)!;
    return { id, slot: c.slot, rarity: c.rarity, rarityName: RARITY[c.rarity], mult: s.multBps[c.rarity]! / 10_000,
      stock: STOCKS[c.stockId]?.key ?? '?', units: Number(c.mintedUnits) / UNITS, valueUsd: valueAtMint(c, p) };
  });
  return { packId, state: p.state, requestId: p.requestId?.toString() ?? null, random: p.random, to: p.to, openTx: p.openedTx, priceUsd: p.inputs ? 0 : usd6(s.price), totalUsd: cards.reduce((a, c) => a + c.valueUsd, 0), cards };
}

/** Totals for the landing's live strip, all from Goral's own events. */
export async function stats() {
  const ix = await index();
  const packs = [...ix.packs.values()];
  const cards = [...ix.cards.values()];
  return {
    packsOpened: packs.filter((p) => !p.inputs && p.state === 2).length,
    packsBought: packs.filter((p) => !p.inputs).length,
    cardsLive: cards.filter((c) => !c.gone).length,
    cardsSold: cards.filter((c) => c.gone === 'sold').length,
    cardsRedeemed: cards.filter((c) => c.gone === 'redeemed').length,
    holders: new Set(cards.filter((c) => !c.gone).map((c) => c.owner)).size,
    giftsSent: packs.filter((p) => p.payer !== p.to).length + ix.cardGifts.size,
    clubs: ix.clubs.size,
    circles: ix.circles.size,
    reactions: [...ix.reactions.values()].reduce((a, r) => a + r.reduce((x, y) => x + y, 0), 0),
    block: ix.head,
  };
}

export const reactionCounts = async (packId: number) => (await index()).reactions.get(packId) ?? [0, 0, 0, 0, 0, 0];
