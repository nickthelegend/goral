/* Base Stocks Maxxing partners, integrated for real where they have a public API, and "Setup required" where they need
 * a key Goral doesn't have. Read Nov 29 2026 from each partner's docs:
 *  - BaseStonk (all three tracks): public REST API, no key. GET /api/v1/launchpad/tokens?pair=<stock token> lists the
 *    community coins launched against a stock (docs.basestonk.io/integration/api, OpenAPI at
 *    api.basestonk.io/api/v1/openapi.json). Goral shows each stock's coins and links to launch one for a club.
 *  - Coinbase / Base Tokenized Stocks API: api.coinbase.com/v1/tokenized-stocks, read-only, no key
 *    (docs.base.org/sdks/tokenized-stocks/overview): names, icons and the B20 registry count.
 *  - Bankr (all tracks): Agent and Wallet APIs need X-API-Key (docs.bankr.bot). Setup required: BANKR_API_KEY.
 *  - o1 Exchange (Meme): launchpad API needs x-api-key (docs.o1.exchange). Setup required: O1_API_KEY.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import type { Address } from 'viem';
import { STOCKS } from '@goral/core';

const BASESTONK = 'https://api.basestonk.io/api/v1/launchpad';
const cache = new Map<string, { at: number; v: unknown }>();
async function cached<T>(key: string, ttl: number, f: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.v as T;
  const v = await f();
  cache.set(key, { at: Date.now(), v });
  return v;
}

export interface CommunityCoin { symbol: string; name: string; address: Address; marketcapUsd: number | null; volume24hUsd: number | null; holders: number | null; imageUrl: string | null; url: string }

/** Community coins launched on BaseStonk against a stock, biggest first. */
export async function communityCoins(stockKey: string, limit = 6) {
  const st = STOCKS.find((s) => s.key === stockKey.toUpperCase());
  if (!st) throw new Error(`Unknown stock ${stockKey}`);
  return cached(`bs:${st.key}:${limit}`, 120_000, async () => {
    const r = await fetch(`${BASESTONK}/tokens?pair=${st.token}&sort=marketcap&limit=${limit}&view=list`, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`BaseStonk answered ${r.status}`);
    const j = (await r.json()) as { total: number; tokens: { symbol: string; name: string; address: Address; marketcapUsd?: number; volume24hUsd?: number; holders?: number; imageUrl?: string }[] };
    return {
      stock: st.key, pairToken: st.token, total: j.total, source: 'BaseStonk', launchUrl: 'https://basestonk.io/create',
      coins: j.tokens.map((t): CommunityCoin => ({ symbol: t.symbol, name: t.name, address: t.address, marketcapUsd: t.marketcapUsd ?? null, volume24hUsd: t.volume24hUsd ?? null, holders: t.holders ?? null, imageUrl: t.imageUrl ?? null, url: `https://basestonk.io/token/${t.address}` })),
    };
  });
}

/** Coinbase's tokenized-stock registry entry for each of Goral's stocks, plus the registry's size. */
export async function stockRegistry() {
  return cached('registry', 3_600_000, async () => {
    const r = await fetch('https://api.coinbase.com/v1/tokenized-stocks?page_size=1000', { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`Coinbase tokenized-stocks API answered ${r.status}`);
    const j = (await r.json()) as { tokens?: { contract_address: string; symbol: string; name: string; icon_url?: string; multiplier?: number }[] };
    const rows = j.tokens ?? [];
    const find = (token: string) => rows.find((x) => x.contract_address.toLowerCase() === token.toLowerCase());
    return { total: rows.length, source: 'api.coinbase.com/v1/tokenized-stocks', stocks: STOCKS.map((s) => { const f = find(s.token); return { key: s.key, token: s.token, listed: !!f, name: f?.name ?? null, icon: f?.icon_url ?? null }; }) };
  });
}

/** What each partner integration can do right now. */
export function partnerStatus() {
  return [
    { partner: 'BaseStonk', tracks: ['Meme', 'Agentic', 'Programmable'], status: 'live', what: 'Community coins paired with each stock, on every pack and club page; "Launch your club\'s coin" links to BaseStonk.', docs: 'https://docs.basestonk.io/integration/api' },
    { partner: 'Coinbase Tokenized Stocks API', tracks: ['all'], status: 'live', what: 'The B20 registry behind Goral\'s stock list.', docs: 'https://docs.base.org/sdks/tokenized-stocks/overview' },
    { partner: 'Bankr', tracks: ['Meme', 'Agentic', 'Programmable'], status: process.env.BANKR_API_KEY ? 'configured' : 'Setup required: BANKR_API_KEY', what: 'Agent and wallet APIs (X-API-Key).', docs: 'https://docs.bankr.bot' },
    { partner: 'o1 Exchange', tracks: ['Meme'], status: process.env.O1_API_KEY ? 'configured' : 'Setup required: O1_API_KEY', what: 'Stock-paired launch API (x-api-key).', docs: 'https://docs.o1.exchange/launchpad/introduction' },
    { partner: 'Stonks Exchange, Feel.cash, Clanker, Hydropump, Sento', tracks: ['Meme'], status: 'not integrated', what: 'Their prizes need a real token launched on their own launchpad with mainnet volume, which is a business decision, not a code one.', docs: 'https://www.base.org/stocksmaxxing' },
  ];
}
