/* Goral web: the server API. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
export interface Rarity { name: string; weight: number; oneIn: number; mult: number; cardUsd: number; units: number }
export interface Pack {
  id: number; name: string; live: boolean; cards: number; priceUsd: number; entropyFeeWei: string; evBps: number; oddsHash: string; goral: string;
  stock: { key: string; symbol: string; name: string; token: string; feed: string; priceUsd: number; color: string };
  rarities: Rarity[];
  reserve: { freeUnits: number; lockedPerPackUnits: number; packsCovered: number; canBuy: boolean };
}
export interface Card {
  id: number; owner: string; packId: number; slot: number; rarity: number; rarityName: string; mult: number; setUsed: boolean;
  stock: { key: string; symbol: string; name: string; token: string; color?: string }; units: number; unitsRaw: string; shares: number; valueUsd: number; seriesName: string;
}
export interface Binder { owner: string; cards: Card[]; totalUsd: number; name: { name: string | null } | null }
export interface PackCards { packId: number; state: number; seq: number; random?: string; openTx?: string; priceUsd?: number; totalUsd?: number; cards: { id: number; slot: number; rarity: number; rarityName: string; mult: number; stock: string; units: number; valueUsd: number }[] }
export interface Health { ok: boolean; network: 'fork' | 'mainnet'; block: string | null; goral: string | null; builderCode: string; builderCodeValue: string | null; paymaster: string; agent: unknown; entropy: { contract: string; provider: string | null; revealer: string }; attestHeader: string }
export interface Verify {
  card: number; pack: number; slot: number; series: string; oddsHash: string; roll: number; match: boolean; recomputedRandom: string; storedRandom: string;
  entropy: { contract: string; provider: string; sequence: number; userContribution: string; providerRevelation: string; randomFromEvent: string; requestTx: string; revealTx: string };
  table: { name: string; from: number; to: number; mult: number }[]; derived: { rarity: number; name: string }; onChain: { rarity: number; name: string };
}
export interface Pull { packId: number; to: string; name: string | null; best: { cardId: number; rarity: number; name: string; stockId: number } | null; tx: string }
export interface SetDef { id: number; stockIds: number[]; bonusBps: number; name: string }

async function j<T>(r: Response): Promise<T> {
  const b = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw Object.assign(new Error((b as { error?: string }).error || `HTTP ${r.status}`), { code: (b as { code?: string }).code });
  return b as T;
}
export const api = {
  health: () => fetch('/api/health').then((r) => j<Health>(r)),
  packs: () => fetch('/api/packs').then((r) => j<{ packs: Pack[] }>(r)).then((x) => x.packs),
  binder: (a: string) => fetch(`/api/binder/${a}`).then((r) => j<Binder>(r)),
  verify: (id: number) => fetch(`/api/card/${id}/verify`).then((r) => j<Verify>(r)),
  packCards: (id: number) => fetch(`/api/pack/${id}/cards`).then((r) => j<PackCards>(r)),
  price: (stock: string) => fetch(`/api/price/${stock}`).then((r) => j<PriceHistory>(r)),
  feed: () => fetch('/api/feed').then((r) => j<{ pulls: Pull[] }>(r)).then((x) => x.pulls),
  sets: () => fetch('/api/sets').then((r) => j<{ sets: SetDef[] }>(r)).then((x) => x.sets),
  ripCheck: (attest: string) => fetch('/api/rip/check', { method: 'POST', headers: { 'x-goral-attest': attest } }).then((r) => j<{ ok: boolean; builderCode: string | null; goral: string; usdc: string }>(r)),
  forkFund: (address: string) => fetch('/api/fork/fund', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) }).then((r) => j<{ ok: boolean; usdcTx: string }>(r)),
};

export const usd = (x: number, d = 2) => (x >= 1000 ? `$${x.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : `$${x.toFixed(x < 0.1 && x > 0 ? 3 : d)}`);
export const short = (a?: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '');
export const ATTEST = 'adult-not-us-allowed';
export const RARITY_COLORS = ['#8A90A6', '#1FE5E0', '#4D8DFF', '#9D4BFF', '#FF6AD5', '#FFC65E', '#B8F2FF', '#FFE08A'];

/** "1 in 50,000" for rare outcomes, "71.3%" for common ones. */
export const chance = (oneIn: number, weight?: number) => (oneIn < 10 && weight != null ? `${(weight / 10_000).toFixed(1)}%` : `1 in ${oneIn.toLocaleString('en-US')}`);

export interface PriceHistory { stock: string; feed: string; points: { t: number; p: number }[] }
