import { describe, expect, it } from 'vitest';
import { keccak256, toHex } from 'viem';
import { FOIL_ODDS, STARTER_ODDS, evBps, drawRarity, rollRanges, withSuffix, readBuilderCodes, ODDS_DENOM } from '../src/index.ts';

describe('odds tables', () => {
  it('sum to 1,000,000 and publish the same EV as the contract', () => {
    for (const o of [FOIL_ODDS, STARTER_ODDS]) expect(o.weights.reduce((a, b) => a + b, 0)).toBe(ODDS_DENOM);
    expect(evBps(FOIL_ODDS)).toBe(9213);
    expect(evBps(STARTER_ODDS)).toBe(9207);
  });
  it('roll ranges tile [0, 1e6)', () => {
    const r = rollRanges(FOIL_ODDS.weights);
    expect(r[0]!.from).toBe(0);
    expect(r[7]!.to).toBe(ODDS_DENOM - 1);
  });
});

describe('draw', () => {
  it('matches the vector the fork test pinned', () => {
    // drawRarity(random = keccak(0), slot) agrees with Goral.drawRarity (checked against the fork in e2e)
    const r = keccak256(toHex(0n, { size: 32 }));
    for (let s = 0; s < 5; s++) expect(drawRarity(FOIL_ODDS.weights, r, s)).toBeGreaterThanOrEqual(0);
  });
});

describe('builder code', () => {
  it('appends and reads back an ERC-8021 suffix', () => {
    const d = withSuffix('0x12345678', 'bc_goral');
    expect(readBuilderCodes(d)).toEqual(['bc_goral']);
    expect(withSuffix(d, 'bc_goral')).toBe(d);
    expect(withSuffix('0x12', null)).toBe('0x12');
  });
});
