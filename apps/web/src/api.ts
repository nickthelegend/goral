/* Goral web: the server API, typed. Every number on screen comes from here (Base, Chainlink, BaseStonk), never invented.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
export interface Rarity { name: string; weight: number; oneIn: number; mult: number; cardUsd: number; units: number }
export interface StockRef { key: string; symbol: string; name: string; token?: string; feed?: string; color?: string }
export interface Pack {
  id: number; name: string; live: boolean; cards: number; priceUsd: number; evBps: number; oddsHash: string; goral: string; holdersOnly: string | null;
  stock: StockRef & { priceUsd: number | null; priceUpdatedAt: number | null };
  drop: { chainTime: number; observedAt: number; startsAt: number; endsAt: number; cap: number; issued: number } | null;
  rarities: Rarity[];
  reserve: { freeUnits: number; lockedPerPackUnits: number; packsCovered: number; canBuy: boolean; error?: string };
}
export interface Card {
  id: number; owner: string; packId: number; slot: number; rarity: number; rarityName: string; mult: number; setUsed?: boolean; nextUnits: number | null;
  stock: StockRef; units: number; unitsRaw: string; shares: number | null; pulledAtUsd: number; valueUsd: number | null; priceUpdatedAt: number | null;
  seriesName: string; seriesId: number; mintedTx: string; gone: 'redeemed' | 'sold' | 'traded' | null;
  gift?: { from: string; to: string; unlockAt: number; state: string } | null;
}
export interface Binder { pendingTrades: { id: number; unlockAt: number }[]; badges: boolean[] | null; owner: string; cards: Card[]; totalUsd: number; name: string | null }
export interface PackCards { packId: number; state: number; requestId: string | null; random?: string; openTx?: string; priceUsd?: number; totalUsd?: number; to?: string; cards: { id: number; slot: number; rarity: number; rarityName: string; mult: number; stock: string; units: number; valueUsd: number }[] }
export interface Health {
  ok: boolean; network: 'fork' | 'mainnet'; block: string | null; goral: string | null; circles: string | null; social: string | null;
  badges: string | null;
  market: string | null;
  builderCode: string; builderCodeValue: string | null; paymaster: string; agent: unknown; attestHeader: string;
  vrf: { coordinator: string; keyHash: string | null; subId: string | null; fulfiller: string; docs: string };
}
export interface Verify {
  trade: { inputs: number[]; selected: number; weight: number; stock: string; units: string } | null;
  card: number; pack: number; slot: number; series: string; oddsHash: string; roll: number; match: boolean; recomputedRandom: string; storedRandom: string;
  vrf: { coordinator: string; keyHash: string; forkKey: boolean; requestId: string; preSeed: string; requestBlock: number; blockHash: string; actualSeed: string; gamma: string[] | null; proofOk: boolean; proofWhy: string | null; output: string; outputMatchesEvent: boolean; requestTx: string; fulfilTx: string; keyOk: boolean };
  table: { name: string; from: number; to: number; mult: number }[]; derived: { rarity: number; name: string }; onChain: { rarity: number; name: string };
}
export interface Pull {
  packId: number; series: string; to: string; name: string | null; gift: boolean; tx: string; block: number; valueAtPullUsd: number; priceUsd: number;
  best: { cardId: number; rarity: number; name: string; stock: string; mult: number } | null; cards: { id: number; rarity: number }[];
  reactions: number[]; mine: number | null;
}
export interface Leaderboards {
  topPulls: Pull[]; mostLoved: (Pull & { score: number })[];
  topBinders: { owner: string; name: string | null; cards: number; valueUsd: number; best: number }[];
  mostRipped: { owner: string; name: string | null; packs: number }[];
}
export interface GiftPack { packId: number; series: string; seriesId: number; from: string; fromName: string | null; to: string; toName: string | null; unlockAt: number; unlocked: boolean; state: number; boughtTx: string; viaCircle: boolean }
export interface Gifts { wallet: string; sealedPacks: GiftPack[]; sentPacks: GiftPack[]; cardsIn: { cardId: number; from: string; unlockAt: number; unlocked: boolean; card: Card }[]; cardsOut: { cardId: number; to: string; state: string; unlockAt: number; card: Card }[] }
export interface ClubRow { id: number; name: string; motto: string; open: boolean; gate: string | null; founder: string; members: number; cards: number; valueUsd: number }
export interface Club { id: number; name: string; motto: string; open: boolean; gate: string | null; founder: string; members: { address: string; name: string | null; eligible: boolean; cards: number; valueUsd: number }[]; binder: Card[]; totalUsd: number; createdTx: string }
export interface Circle { id: number; seriesId: number; series: string; priceUsd: number; host: string; joinUntil: number; name: string; state: number; joinOpen: boolean; members: string[]; memberNames: (string | null)[]; packIds: number[]; dealt?: { givers: string[]; receivers: string[]; packIds: number[]; tx: string } }
export interface SellQuote { cardId: number; stock: string; units: number; router: string; data: string; quotedUsdc: number; minUsdcOut: string; minUsd: number; slippageBps: number }
export interface Feed { key: string; name: string; feed: string; hours: string; price: number | null; updatedAt: number | null; inGoral: boolean; error?: string }
export interface Coins { stock: string; total: number; launchUrl: string; coins: { symbol: string; name: string; address: string; marketcapUsd: number | null; holders: number | null; imageUrl: string | null; url: string }[] }
export interface Partner { partner: string; tracks: string[]; status: string; what: string; docs: string }
export interface Stats { packsOpened: number; packsBought: number; cardsLive: number; cardsSold: number; cardsRedeemed: number; holders: number; giftsSent: number; clubs: number; circles: number; reactions: number; block: number }
export interface SetDef { id: number; stockIds: number[]; bonusBps: number; name: string }
export interface PriceHistory { stock: string; feed: string; points: { t: number; p: number }[] }

async function j<T>(r: Response): Promise<T> {
  const b = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Object.assign(new Error((b as { error?: string }).error || `HTTP ${r.status}`), { code: (b as { code?: string }).code, status: r.status });
  return b as T;
}
const g = <T>(p: string, h?: Record<string, string>) => fetch(p, { headers: h }).then((r) => j<T>(r));

export const ATTEST = 'adult-not-us-allowed';
export const api = {
  market: () => g<{ listings: { card: Card; price: string; seller: string }[]; floors: { rarity: string; price: string | null }[] }>('/api/market'),
  health: () => g<Health>('/api/health'),
  packs: () => g<{ packs: Pack[] }>('/api/packs').then((x) => x.packs),
  binder: (a: string) => g<Binder>(`/api/binder/${a}`),
  card: (id: number) => g<Card>(`/api/card/${id}`),
  verify: (id: number) => g<Verify>(`/api/card/${id}/verify`),
  packCards: (id: number) => g<PackCards>(`/api/pack/${id}/cards`),
  price: (stock: string) => g<PriceHistory>(`/api/price/${stock}`),
  feed: (viewer?: string) => g<{ pulls: Pull[]; emoji: string[] }>(`/api/feed${viewer ? `?viewer=${viewer}` : ''}`),
  stats: () => g<Stats>('/api/stats'),
  leaderboards: () => g<Leaderboards>('/api/leaderboards'),
  feeds: () => g<{ feeds: Feed[]; docs: string }>('/api/feeds'),
  gifts: (a: string) => g<Gifts>(`/api/gifts/${a}`),
  clubs: () => g<{ clubs: ClubRow[] }>('/api/clubs').then((x) => x.clubs),
  club: (id: number) => g<Club>(`/api/club/${id}`),
  circles: () => g<{ circles: Circle[] }>('/api/circles').then((x) => x.circles),
  sellQuote: (id: number) => g<SellQuote>(`/api/sell/${id}/quote`, { 'x-goral-attest': ATTEST }),
  resolve: (name: string) => g<{ name: string; address: string }>(`/api/resolve/${encodeURIComponent(name)}`),
  coins: (stock: string) => g<Coins>(`/api/partners/basestonk/${stock}`),
  partners: () => g<{ partners: Partner[] }>('/api/partners').then((x) => x.partners),
  sets: () => g<{ sets: SetDef[] }>('/api/sets').then((x) => x.sets),
  ripCheck: () => fetch('/api/rip/check', { method: 'POST', headers: { 'x-goral-attest': ATTEST } }).then((r) => j<{ ok: boolean; builderCode: string | null; goral: string; usdc: string }>(r)),
  forkFund: (address: string) => fetch('/api/fork/fund', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) }).then((r) => j<{ ok: boolean; usdcTx: string }>(r)),
};

export const usd = (x: number | null | undefined, d = 2) => (x == null ? '—' : x >= 1000 ? `$${x.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : `$${x.toFixed(x < 0.1 && x > 0 ? 3 : d)}`);
export const short = (a?: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '');
export const who = (addr: string, name?: string | null) => name ?? short(addr);
export const RARITY = ['Common', 'Uncommon', 'Rare', 'Super Rare', 'Epic', 'Legendary', 'Mythic', 'Grail'];
export const RARITY_COLORS = ['#a8a29a', '#5fd3a5', '#4aa8ff', '#9b7bff', '#ff5ca8', '#ffb03b', '#ff6a3d', '#ffe27a'];
export const EMOJI = ['🔥', '🚀', '💎', '💀', '🤡', '🐐'];
/** "1 in 50,000" for rare outcomes, "71.3%" for common ones. */
export const chance = (oneIn: number, weight?: number) => (oneIn < 10 && weight != null ? `${(weight / 10_000).toFixed(1)}%` : `1 in ${oneIn.toLocaleString('en-US')}`);
/** "1 day", "3 days": every count in the UI goes through this. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const ago = (t: number) => {
  const s = Math.max(0, Date.now() / 1000 - t);
  return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};
export const until = (t: number) => {
  const s = t - Date.now() / 1000;
  if (s <= 0) return 'open now';
  return s < 3600 ? `in ${Math.ceil(s / 60)} min` : s < 172800 ? `in ${Math.round(s / 3600)} h` : `in ${plural(Math.round(s / 86400), 'day')}`;
};
