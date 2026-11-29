/* Goral on Base: every address and number the app, server, agent and deploy script share.
 * Read on Base mainnet on Nov 29 2026:
 *  - tokens from api.coinbase.com/v1/tokenized-stocks (435 Coinbase tokenized stocks, B20, 8 decimals);
 *  - Chainlink equity feeds from docs.chain.link/data-feeds/price-feeds/addresses?network=base ("Coinbase NVDA" …),
 *    each checked on chain: description(), decimals() = 8, aggregator() = the listed OCR2 aggregator;
 *  - Chainlink VRF v2.5 from docs.chain.link/vrf/v2-5/supported-networks (BASE Mainnet), checked on chain:
 *    s_provingKeys(keyHash) = (true, maxGas) for both lanes, s_config().maxGasLimit = 2,500,000.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import type { Address } from 'viem';

export const CHAIN_ID = 8453;
export const USDC: Address = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

/** Chainlink VRF v2.5 on Base mainnet (docs.chain.link/vrf/v2-5/supported-networks, "BASE Mainnet"). */
export const VRF = {
  coordinator: '0xd5D517aBE5cF79B7e95eC98dB0f0277788aFF634' as Address,
  wrapper: '0xb0407dbe851f8318bd31404A49e658143C982F23' as Address,
  link: '0x88Fb150BDc53A65fe94Dea0c9BA0a6dAf8C6e196' as Address,
  keyHash2gwei: '0x00b81b5a830cb0a4009fbd8904de511e28631e62ce5ad231373d3cdad373ccab' as const,
  keyHash30gwei: '0xdc2f87677b01473c763cb0aee938ed3341512f6057324a584e5944e786144d70' as const,
  nativePremiumPct: 60,
  linkPremiumPct: 50,
  maxGasLimit: 2_500_000,
  confirmations: 3,
  docs: 'https://docs.chain.link/vrf/v2-5/supported-networks',
} as const;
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
  // NVIDIA and Tesla price from Chainlink's 24/7 feeds, so packs stay priced over weekends
  { key: 'NVDA', symbol: 'NVDAc', name: 'NVIDIA', token: '0xb20000000000000000000078ee7ce2fE4908108C', feed: '0x48D9731AF6cc55b879FE76a4Bd1A6c2C0bDaf944', sector: 1, logo: '', color: '#76B900' },
  { key: 'TSLA', symbol: 'TSLAc', name: 'Tesla', token: '0xb2000000000000000000001e800a7f5189430cD0', feed: '0xa5Ccd0315346b9A8A1D0AFEcD7Cc4e820e405e96', sector: 2, logo: '', color: '#E31937' },
  { key: 'SPCX', symbol: 'SPCXc', name: 'SpaceX', token: '0xb2000000000000000000007b9fcbd005511aCBd5', feed: '0x6A634B235903C4ad6376892180d6fF8612e3Fa68', sector: 2, logo: '', color: '#C9D1E0' },
  { key: 'AAPL', symbol: 'AAPLc', name: 'Apple', token: '0xb200000000000000000000C2e324d24d7eEcd1fb', feed: '0x787f13dEa48Db0897CbCDD985de77809D837F988', sector: 0, logo: '', color: '#E8E8ED' },
];

/** Every Chainlink equity feed on Base (docs.chain.link, network=base, "Coinbase Tokenized Equity"), 8 decimals,
 * 24 h heartbeat, 0.5% deviation. "24/5" feeds hold the last price outside US market hours. */
export const CHAINLINK_EQUITY_FEEDS: { key: string; name: string; feed: Address; hours: '24/5' | '24/7' }[] = [
  { key: 'NVDA', name: 'Coinbase NVDA (24/7)', feed: '0x48D9731AF6cc55b879FE76a4Bd1A6c2C0bDaf944', hours: '24/7' },
  { key: 'TSLA', name: 'Coinbase TSLA (24/7)', feed: '0xa5Ccd0315346b9A8A1D0AFEcD7Cc4e820e405e96', hours: '24/7' },
  { key: 'GOOGL', name: 'Coinbase GOOGL (24/7)', feed: '0xdD9b9EC942477AA672a15adF91AC5089BD86cD85', hours: '24/7' },
  { key: 'SPCX', name: 'Coinbase SPCX', feed: '0x6A634B235903C4ad6376892180d6fF8612e3Fa68', hours: '24/5' },
  { key: 'AAPL', name: 'Coinbase AAPL', feed: '0x787f13dEa48Db0897CbCDD985de77809D837F988', hours: '24/5' },
  { key: 'AMZN', name: 'Coinbase AMZN', feed: '0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295', hours: '24/5' },
  { key: 'META', name: 'Coinbase META', feed: '0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D', hours: '24/5' },
  { key: 'MSFT', name: 'Coinbase MSFT', feed: '0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c', hours: '24/5' },
  { key: 'COIN', name: 'Coinbase COIN', feed: '0x408e44f504A7371a345F03a73dDC96A4b48e8aa7', hours: '24/5' },
  { key: 'MSTR', name: 'Coinbase MSTR', feed: '0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a', hours: '24/5' },
  { key: 'CRCL', name: 'Coinbase CRCL', feed: '0x0231cF2635D1E17bB5c2462cc7504Ba1fBd61f33', hours: '24/5' },
  { key: 'INTC', name: 'Coinbase INTC', feed: '0xAB657C39bac0D5886250D70849e2E3E008F2EECB', hours: '24/5' },
  { key: 'SNDK', name: 'Coinbase SNDK', feed: '0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA', hours: '24/5' },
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

/** Holder perk odds: the same multipliers as Foil, more weight above Common. EV 97.05% per card (Foil: 92.13%). */
export const HOLDER_ODDS: OddsTable = {
  weights: [700_000, 200_000, 70_000, 18_000, 10_000, 1_700, 280, 20],
  multBps: [5_000, 10_000, 20_000, 50_000, 100_000, 250_000, 1_000_000, 10_000_000],
};

/** Holders-only series (Goral.setSeriesGate): only wallets holding a card of that stock can buy them. */
export const HOLDER_SERIES: SeriesDef[] = [
  { stock: 'NVDA', cards: 3, priceUsd: 1, odds: HOLDER_ODDS, name: 'NVIDIA Holders' },
  { stock: 'TSLA', cards: 3, priceUsd: 1, odds: HOLDER_ODDS, name: 'Tesla Holders' },
];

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
