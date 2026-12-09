// Copyright (c) 2026 Nivesh Gajengi. MIT License.
// The published configuration is what the deploy script writes on chain, so its invariants are tested here.
import { describe, expect, it } from 'vitest';
import { keccak256, toHex } from 'viem';
import {
  FOIL_ODDS, HOLDER_ODDS, HOLDER_SERIES, ODDS_DENOM, RARITY, SERIES, SETS, STARTER_ODDS, STOCKS,
  evBps, rarityOf, readBuilderCodes, rollRanges, slotRoll, stockByKey, validCode,
} from '../src/index.ts';

const TABLES = { FOIL_ODDS, STARTER_ODDS, HOLDER_ODDS };

describe('every odds table', () => {
  it.each(Object.entries(TABLES))('%s: eight rarities, weights sum to 1,000,000, multipliers rise', (_, o) => {
    expect(o.weights).toHaveLength(RARITY.length);
    expect(o.multBps).toHaveLength(RARITY.length);
    expect(o.weights.reduce((a, b) => a + b, 0)).toBe(ODDS_DENOM);
    for (let i = 1; i < o.multBps.length; i++) expect(o.multBps[i]!).toBeGreaterThan(o.multBps[i - 1]!);
  });
  it.each(Object.entries(TABLES))('%s: expected value stays under 100% (the disclosed house edge)', (_, o) => {
    expect(evBps(o)).toBeLessThan(10_000);
    expect(evBps(o)).toBeGreaterThan(9_000);
  });
  it('holder odds pay more than foil, as the holder perk promises', () => {
    expect(evBps(HOLDER_ODDS)).toBe(9705);
    expect(evBps(HOLDER_ODDS)).toBeGreaterThan(evBps(FOIL_ODDS));
  });
});

describe('draw boundaries', () => {
  it('each roll range edge lands on its own rarity', () => {
    for (const [i, r] of rollRanges(FOIL_ODDS.weights).entries()) {
      expect(rarityOf(FOIL_ODDS.weights, r.from)).toBe(i);
      expect(rarityOf(FOIL_ODDS.weights, r.to)).toBe(i);
    }
  });
  it('slot rolls stay inside [0, 1e6) and differ by slot', () => {
    const random = keccak256(toHex('goral'));
    const rolls = [0, 1, 2, 3, 4].map((s) => slotRoll(random, s));
    for (const r of rolls) expect(r >= 0 && r < ODDS_DENOM).toBe(true);
    expect(new Set(rolls).size).toBe(rolls.length);
  });
});

describe('series and sets', () => {
  const all = [...SERIES.fork, ...SERIES.mainnet, ...HOLDER_SERIES];
  it('every series names a configured stock, a positive price and at least one card', () => {
    for (const s of all) {
      expect(() => stockByKey(s.stock)).not.toThrow();
      expect(s.priceUsd).toBeGreaterThan(0);
      expect(s.cards).toBeGreaterThan(0);
    }
  });
  it('every set names configured stocks only and pays a bonus between 0 and 100%', () => {
    for (const set of SETS) {
      for (const k of set.stocks) expect(() => stockByKey(k)).not.toThrow();
      expect(set.bonusBps).toBeGreaterThan(0);
      expect(set.bonusBps).toBeLessThan(10_000);
    }
  });
  it('finds a stock by ticker or symbol in any case, and refuses an unknown one', () => {
    expect(stockByKey('nvda').symbol).toBe('NVDAc');
    expect(stockByKey('tslac').key).toBe('TSLA');
    expect(() => stockByKey('MSFT')).toThrow(/Unknown stock/);
  });
  it('every stock token and feed is a distinct address', () => {
    const addrs = STOCKS.flatMap((s) => [s.token.toLowerCase(), s.feed.toLowerCase()]);
    expect(new Set(addrs).size).toBe(addrs.length);
  });
});

describe('builder codes', () => {
  it('accepts printable codes up to 64 characters and refuses the rest', () => {
    expect(validCode(' bc_goral ')).toBe('bc_goral');
    expect(validCode('')).toBeNull();
    expect(validCode('has space')).toBeNull();
    expect(validCode('x'.repeat(65))).toBeNull();
    expect(validCode(null)).toBeNull();
  });
  it('reads no codes from calldata that carries no suffix', () => {
    expect(readBuilderCodes('0x12345678')).toBeNull();
  });
});
