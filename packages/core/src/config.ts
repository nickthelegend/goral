/* Goral on Base: every address and number the app, server, agent and deploy script share.
 * Stocks, feeds and multipliers were read on Base mainnet on Nov 29 2026:
 *  - tokens from api.coinbase.com/v1/tokenized-stocks (435 Coinbase tokenized stocks, B20, 8 decimals);
 *  - Chainlink feeds by their description() ("Coinbase NVDA" …);
 *  - Pyth Entropy v2 and its default provider from docs.pyth.network/entropy/chainlist.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import type { Address } from 'viem';

export const CHAIN_ID = 8453;
export const USDC: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const ENTROPY: Address = '0x6E7D74FA7d5c90FEF9F0512987605a6d546181Bb';
export const ENTROPY_DEFAULT_PROVIDER: Address = '0x52DeaA1c84233F7bb8C8A45baeDE41091c616506';
export const KYBER_ROUTER: Address = '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5';

export interface StockDef {
  key: string; // NVDA
  symbol: string; // NVDAc
  name: string;
  token: Address;
  feed: Address;
  sector: number;
  logo: string; // Coinbase registry icon
  color: string; // foil tint in the UI
}

/** Sector ids: 0 = Big Tech, 1 = AI and chips, 2 = Musk-verse. */
export const SECTORS = ['Big Tech', 'AI & chips', 'Musk-verse'];

export const STOCKS: StockDef[] = [
  { key: 'NVDA', symbol: 'NVDAc', name: 'NVIDIA', token: '0xb20000000000000000000078ee7ce2fE4908108C', feed: '0x04689a41629776563E6822F76f2e57D148d28513', sector: 1, logo: '', color: '#76B900' },
  { key: 'TSLA', symbol: 'TSLAc', name: 'Tesla', token: '0xb2000000000000000000001e800a7f5189430cD0', feed: '0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4', sector: 2, logo: '', color: '#E31937' },
  { key: 'SPCX', symbol: 'SPCXc', name: 'SpaceX', token: '0xb2000000000000000000007b9fcbd005511aCBd5', feed: '0x6A634B235903C4ad6376892180d6fF8612e3Fa68', sector: 2, logo: '', color: '#C9D1E0' },
  { key: 'AAPL', symbol: 'AAPLc', name: 'Apple', token: '0xb200000000000000000000C2e324d24d7eEcd1fb', feed: '0x787f13dEa48Db0897CbCDD985de77809D837F988', sector: 0, logo: '', color: '#E8E8ED' },
];

export const RARITY = ['Common', 'Uncommon', 'Rare', 'Super Rare', 'Epic', 'Legendary', 'Mythic', 'Grail'] as const;
export type RarityName = (typeof RARITY)[number];
export const ODDS_DENOM = 1_000_000;

export interface OddsTable { weights: number[]; multBps: number[] }

/** "Foil" odds: 0.5x to a 1,000x Grail (1 in 50,000 per card). EV 92.13% per card. */
export const FOIL_ODDS: OddsTable = {
  weights: [712_780, 200_000, 60_000, 16_000, 10_000, 1_000, 200, 20],
  multBps: [5_000, 10_000, 20_000, 50_000, 100_000, 250_000, 1_000_000, 10_000_000],
};

/** "Starter" odds for a small mainnet vault: 0.6x to a 25x Grail (1 in 10,000). EV 92.07% per card. */
export const STARTER_ODDS: OddsTable = {
  weights: [665_400, 230_000, 60_000, 25_000, 15_000, 3_500, 1_000, 100],
  multBps: [6_000, 12_000, 15_000, 20_000, 40_000, 80_000, 150_000, 250_000],
};

export interface SeriesDef { stock: string; cards: number; priceUsd: number; odds: OddsTable; name: string }
export interface SetDefCfg { stocks: string[]; bonusBps: number; name: string }

/** The fork shows the full 1,000x table; mainnet starts on Starter odds until the vault can cover five Grails. */
export const SERIES: Record<'fork' | 'mainnet', SeriesDef[]> = {
  fork: [
    { stock: 'NVDA', cards: 5, priceUsd: 1, odds: FOIL_ODDS, name: 'NVIDIA Foil' },
    { stock: 'TSLA', cards: 5, priceUsd: 1, odds: FOIL_ODDS, name: 'Tesla Foil' },
    { stock: 'SPCX', cards: 5, priceUsd: 1, odds: FOIL_ODDS, name: 'SpaceX Foil' },
    { stock: 'AAPL', cards: 5, priceUsd: 1, odds: FOIL_ODDS, name: 'Apple Foil' },
  ],
  mainnet: [
    { stock: 'TSLA', cards: 3, priceUsd: 1, odds: STARTER_ODDS, name: 'Tesla Starter' },
    { stock: 'SPCX', cards: 3, priceUsd: 1, odds: STARTER_ODDS, name: 'SpaceX Starter' },
  ],
};

export const SETS: SetDefCfg[] = [
  { stocks: ['TSLA', 'SPCX'], bonusBps: 1_000, name: 'Musk-verse' },
  { stocks: ['NVDA', 'AAPL'], bonusBps: 1_000, name: 'Silicon Valley' },
  { stocks: ['NVDA', 'TSLA', 'SPCX', 'AAPL'], bonusBps: 1_500, name: 'Full Binder' },
];

export const stockByKey = (k: string) => {
  const s = STOCKS.find((x) => x.key === k.toUpperCase() || x.symbol.toUpperCase() === k.toUpperCase());
  if (!s) throw new Error(`Unknown stock ${k}`);
  return s;
};

/** EV per card in bps of its share of the price: sum(weight x multiplier) / 1e6. Matches Goral.expectedValueBps. */
export const evBps = (o: OddsTable) => Math.floor(o.weights.reduce((a, w, i) => a + w * o.multBps[i]!, 0) / ODDS_DENOM);
