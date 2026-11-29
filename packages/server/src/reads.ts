/* Everything the app reads from Base: packs with live quotes and odds, a wallet's binder, the pull feed, and
 * "flip any card", which re-derives a card's rarity from Pyth Entropy's own events.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { getAddress, parseAbiItem, type Address, type Hex } from 'viem';
import { ENTROPY, RARITY, STOCKS, entropyRandom, goralAbi, rollRanges, slotRoll, rarityOf } from '@goral/core';
import { deployment, publicClient, type Deployment } from './chain.ts';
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

export interface StockOnChain { token: Address; feed: Address; sector: number; listed: boolean; symbol: string }
export interface SeriesOnChain { stockId: number; cards: number; live: boolean; price: bigint; weights: readonly number[]; multBps: readonly number[]; oddsHash: Hex; name: string }

export async function packs() {
  const d = dep();
  const n = Number(await read<bigint>('seriesCount'));
  const out = [];
  for (let id = 0; id < n; id++) {
    const [s, q, ev] = await Promise.all([read<SeriesOnChain>('series', [id]), read<readonly [bigint, bigint, bigint, bigint, bigint, bigint, boolean]>('quote', [id]), read<bigint>('expectedValueBps', [id])]);
    const st = await read<StockOnChain>('stock', [s.stockId]);
    const meta = STOCKS.find((x) => x.key === st.symbol);
    const [price, fee, stockPrice, unitsPerX, locked, free, canBuy] = q;
    const shareUsd = Number(stockPrice) / 1e8;
    const cardUsd = usd6(price) / s.cards;
    out.push({
      id, name: s.name, live: s.live, stock: { key: st.symbol, symbol: meta?.symbol ?? st.symbol, name: meta?.name ?? st.symbol, token: st.token, feed: st.feed, priceUsd: shareUsd, color: meta?.color ?? '#ffffff' },
      cards: s.cards, priceUsd: usd6(price), entropyFeeWei: fee.toString(), evBps: Number(ev), oddsHash: s.oddsHash,
      rarities: RARITY.map((name, i) => ({ name, weight: s.weights[i]!, oneIn: Math.round(1e6 / s.weights[i]!), mult: s.multBps[i]! / 10_000, cardUsd: cardUsd * (s.multBps[i]! / 10_000), units: Number((unitsPerX * BigInt(s.multBps[i]!)) / 10_000n) / UNITS })),
      reserve: { freeUnits: Number(free) / UNITS, lockedPerPackUnits: Number(locked) / UNITS, packsCovered: locked > 0n ? Number(free / locked) : 0, canBuy },
      goral: d.goral,
    });
  }
  return out;
}

export interface CardOnChain { packId: number; slot: number; rarity: number; stockId: number; setUsed: boolean; units: bigint }

export async function card(id: number) {
  const [c, owner] = await Promise.all([read<CardOnChain>('card', [id]), read<Address>('ownerOf', [id]).catch(() => null)]);
  if (!owner) return null;
  const st = await read<StockOnChain>('stock', [c.stockId]);
  const p = await read<{ seriesId: number; stockPrice: bigint; shareMult: bigint; unitsPerX: bigint; price: bigint }>('pack', [c.packId]);
  const s = await read<SeriesOnChain>('series', [p.seriesId]);
  const meta = STOCKS.find((x) => x.key === st.symbol);
  const shares = (Number(c.units) / UNITS) * (Number(p.shareMult) / 1e18);
  return {
    id, owner, packId: Number(c.packId), slot: c.slot, rarity: c.rarity, rarityName: RARITY[c.rarity], mult: s.multBps[c.rarity]! / 10_000, setUsed: c.setUsed,
    stock: { key: st.symbol, symbol: meta?.symbol ?? st.symbol, name: meta?.name ?? st.symbol, token: st.token, color: meta?.color },
    units: Number(c.units) / UNITS, unitsRaw: c.units.toString(), shares, pulledAtUsd: shares * (Number(p.stockPrice) / 1e8),
    seriesId: p.seriesId, seriesName: s.name,
  };
}

export async function binder(owner: Address) {
  const d = dep();
  const next = Number(await read<bigint>('nextCardId'));
  const o = getAddress(owner);
  const ids = Array.from({ length: Math.max(0, next - 1) }, (_, i) => i + 1);
  const owners = await Promise.all(ids.map((id) => read<Address>('ownerOf', [id]).catch(() => null)));
  const mine = ids.filter((_, i) => owners[i] && getAddress(owners[i]!) === o);
  const cards = (await Promise.all(mine.map(card))).filter(Boolean) as NonNullable<Awaited<ReturnType<typeof card>>>[];
  // value each card at the live Chainlink price
  const prices = new Map<string, number>();
  for (const s of new Set(cards.map((c) => c.stock.key))) {
    const st = STOCKS.find((x) => x.key === s);
    if (!st) continue;
    const r = await publicClient().readContract({ address: st.feed, abi: [parseAbiItem('function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)')], functionName: 'latestRoundData' });
    prices.set(s, Number(r[1]) / 1e8);
  }
  const valued = cards.map((c) => ({ ...c, valueUsd: c.shares * (prices.get(c.stock.key) ?? 0) }));
  return { owner: o, goral: d.goral, cards: valued.sort((a, b) => b.rarity - a.rarity || b.valueUsd - a.valueUsd), totalUsd: valued.reduce((a, c) => a + c.valueUsd, 0), name: await basename(o).catch(() => null) };
}

const roundAbi = [
  parseAbiItem('function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)'),
  parseAbiItem('function getRoundData(uint80) view returns (uint80,int256,uint256,uint256,uint80)'),
];
const historyCache = new Map<string, { at: number; v: { stock: string; feed: Address; points: { t: number; p: number }[] } }>();

/** The last `n` Chainlink rounds of a stock's feed, oldest first. Walks back inside the current phase only, so a
 * phase change ends the series early instead of mixing aggregators. Cached for two minutes. */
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

const requested = parseAbiItem('event Requested(address indexed provider, address indexed caller, uint64 indexed sequenceNumber, bytes32 userContribution, uint32 gasLimit, bytes extraArgs)');
const revealed = parseAbiItem('event Revealed(address indexed provider, address indexed caller, uint64 indexed sequenceNumber, bytes32 randomNumber, bytes32 userContribution, bytes32 providerContribution, bool callbackFailed, bytes callbackReturnValue, uint32 callbackGasUsed, bytes extraArgs)');
const packBought = parseAbiItem('event PackBought(uint256 indexed packId, uint32 indexed seriesId, address indexed to, address payer, uint64 seq, address provider, int256 stockPrice, uint256 shareMult, uint256 unitsPerX, uint256 locked)');

/** Re-derives a card from public data only: Entropy's Requested and Revealed events, then the frozen odds. */
export async function verifyCard(id: number) {
  const d = dep();
  const c = await read<CardOnChain>('card', [id]);
  if (!c.units) throw new Error(`Card #${id} does not exist (never minted, or redeemed for its stock)`);
  const p = await read<{ seriesId: number; seq: bigint; provider: Address; random: Hex; boughtAt: bigint }>('pack', [c.packId]);
  const s = await read<SeriesOnChain>('series', [p.seriesId]);
  const c0 = publicClient();
  const boughtLogs = await c0.getLogs({ address: d.goral, event: packBought, args: { packId: BigInt(c.packId) }, fromBlock: BigInt(d.deployBlock) });
  const buyBlock = boughtLogs[0]?.blockNumber;
  if (!buyBlock) throw new Error('PackBought event not found');
  const [reqLogs, revLogs] = await Promise.all([
    c0.getLogs({ address: ENTROPY, event: requested, args: { provider: p.provider, sequenceNumber: p.seq }, fromBlock: buyBlock, toBlock: buyBlock }),
    c0.getLogs({ address: ENTROPY, event: revealed, args: { provider: p.provider, sequenceNumber: p.seq }, fromBlock: buyBlock }),
  ]);
  const req = reqLogs[0];
  const rev = revLogs[0];
  if (!req || !rev) throw new Error('Entropy events not found for this pack yet');
  const recomputed = entropyRandom(req.args.userContribution!, rev.args.providerContribution!);
  const roll = slotRoll(recomputed, c.slot);
  const rarity = rarityOf(s.weights, roll);
  const ranges = rollRanges(s.weights);
  return {
    card: id, pack: Number(c.packId), slot: c.slot, series: s.name, oddsHash: s.oddsHash,
    entropy: { contract: ENTROPY, provider: p.provider, sequence: Number(p.seq), userContribution: req.args.userContribution, providerRevelation: rev.args.providerContribution, randomFromEvent: rev.args.randomNumber, requestTx: req.transactionHash, revealTx: rev.transactionHash },
    recomputedRandom: recomputed, storedRandom: p.random, roll,
    table: RARITY.map((name, i) => ({ name, from: ranges[i]!.from, to: ranges[i]!.to, mult: s.multBps[i]! / 10_000 })),
    derived: { rarity, name: RARITY[rarity] }, onChain: { rarity: c.rarity, name: RARITY[c.rarity] },
    match: recomputed === p.random && recomputed === rev.args.randomNumber && rarity === c.rarity,
  };
}

const opened = parseAbiItem('event PackOpened(uint256 indexed packId, bytes32 random, uint256 firstCardId, uint256 totalUnits)');
const minted = parseAbiItem('event CardMinted(uint256 indexed cardId, uint256 indexed packId, uint8 slot, uint8 rarity, uint16 stockId, uint256 units)');

/** The last pulls on chain: each opened pack, its best card, and the buyer's Basename. */
export async function feed(limit = 12) {
  const d = dep();
  const c0 = publicClient();
  const head = await c0.getBlockNumber();
  const from = BigInt(Math.max(d.deployBlock, Number(head) - 40_000));
  const [buys, mints] = await Promise.all([
    c0.getLogs({ address: d.goral, event: packBought, fromBlock: from }),
    c0.getLogs({ address: d.goral, event: minted, fromBlock: from }),
  ]);
  const openedLogs = await c0.getLogs({ address: d.goral, event: opened, fromBlock: from });
  const rows = openedLogs.slice(-limit).reverse().map((o) => {
    const b = buys.find((x) => x.args.packId === o.args.packId);
    const cs = mints.filter((m) => m.args.packId === o.args.packId);
    const best = cs.reduce((a, m) => (m.args.rarity! > (a?.args.rarity ?? -1) ? m : a), cs[0]);
    return { packId: Number(o.args.packId), to: b?.args.to as Address, best: best ? { cardId: Number(best.args.cardId), rarity: best.args.rarity!, name: RARITY[best.args.rarity!], stockId: best.args.stockId! } : null, tx: o.transactionHash, block: Number(o.blockNumber) };
  });
  const names = await Promise.all(rows.map((r) => (r.to ? basename(r.to).catch(() => null) : null)));
  return rows.map((r, i) => ({ ...r, name: names[i]?.name ?? null }));
}

/** The cards a pack minted (empty while Entropy has not answered). */
export async function packCards(packId: number) {
  const d = dep();
  const p = await read<{ state: number; seriesId: number; seq: bigint; to: Address; random: Hex }>('pack', [packId]);
  if (p.state !== 2) return { packId, state: p.state, seq: Number(p.seq), cards: [] };
  const logs = await publicClient().getLogs({ address: d.goral, event: opened, args: { packId: BigInt(packId) }, fromBlock: BigInt(d.deployBlock) });
  const first = Number(logs[0]?.args.firstCardId ?? 0);
  const s = await read<SeriesOnChain>('series', [p.seriesId]);
  const ids = Array.from({ length: s.cards }, (_, i) => first + i);
  const cards = await Promise.all(ids.map(async (id) => {
    const c = await read<CardOnChain>('card', [id]);
    const st = await read<StockOnChain>('stock', [c.stockId]);
    const pk = await read<{ stockPrice: bigint; shareMult: bigint; price: bigint }>('pack', [packId]);
    const shares = (Number(c.units) / UNITS) * (Number(pk.shareMult) / 1e18);
    return { id, slot: c.slot, rarity: c.rarity, rarityName: RARITY[c.rarity], mult: s.multBps[c.rarity]! / 10_000, stock: st.symbol, units: Number(c.units) / UNITS, valueUsd: shares * (Number(pk.stockPrice) / 1e8) };
  }));
  return { packId, state: p.state, seq: Number(p.seq), random: p.random, to: p.to, openTx: logs[0]?.transactionHash, priceUsd: usd6(s.price), totalUsd: cards.reduce((a, c) => a + c.valueUsd, 0), cards };
}
