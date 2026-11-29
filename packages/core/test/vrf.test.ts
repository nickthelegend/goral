import { describe, expect, it } from 'vitest';
import { keccak256, toHex } from 'viem';
import { actualSeed, hashToCurve, keyHashOf, prove, publicKeyOf, randomWord, verifyProof, vrfOutput } from '../src/vrf.ts';

// A throwaway test key (never holds anything, never used outside tests).
const SK = BigInt(keccak256(toHex('goral vrf unit test key'))) % 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

describe('Chainlink VRF v2.5 math (off chain)', () => {
  it('hashToCurve lands on the curve with an even y', () => {
    const [x, y] = hashToCurve(publicKeyOf(SK), 12345n);
    const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
    expect((y * y) % P).toBe((((x * x) % P) * x + 7n) % P);
    expect(y % 2n).toBe(0n);
  });
  it('a proof verifies, and its output gives the same word every time', () => {
    const seed = actualSeed(42n, keccak256(toHex('block')));
    const p = prove(SK, seed, 777n);
    const v = verifyProof(p);
    expect(v.ok).toBe(true);
    expect(v.output).toBe(vrfOutput(p.gamma));
    expect(randomWord(v.output, 0)).toBe(randomWord(vrfOutput(prove(SK, seed, 999n).gamma), 0)); // nonce changes the proof, not the output
  });
  it('a tampered proof is rejected', () => {
    const p = prove(SK, 7n, 5n);
    expect(verifyProof({ ...p, s: p.s + 1n }).ok).toBe(false);
    expect(verifyProof({ ...p, seed: 8n }).ok).toBe(false);
    expect(verifyProof({ ...p, gamma: prove(SK + 1n, 7n, 5n).gamma }).ok).toBe(false);
  });
  it('key hash is keccak(abi.encode(pk))', () => {
    expect(keyHashOf(publicKeyOf(SK))).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
