/* "Flip any card": the same draw the contract makes, recomputed off chain from public data.
 *  1. Pyth Entropy's Requested event gives the user contribution; its Revealed event gives the provider revelation.
 *  2. random = keccak256(userContribution ‖ providerRevelation ‖ 0x00…00) (Entropy v2 without a blockhash).
 *  3. slot s: x = uint256(keccak256(abi.encode(random, s))) mod 1,000,000, walked up the series' frozen weights.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { encodeAbiParameters, encodePacked, keccak256, type Hex } from 'viem';
import { ODDS_DENOM } from './config.ts';

export function entropyRandom(userContribution: Hex, providerRevelation: Hex): Hex {
  return keccak256(encodePacked(['bytes32', 'bytes32', 'bytes32'], [userContribution, providerRevelation, `0x${'00'.repeat(32)}`]));
}

export function slotRoll(random: Hex, slot: number): number {
  const h = keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint8' }], [random, slot]));
  return Number(BigInt(h) % BigInt(ODDS_DENOM));
}

export function rarityOf(weights: readonly number[], roll: number): number {
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i]!;
    if (roll < acc) return i;
  }
  return weights.length - 1;
}

export const drawRarity = (weights: readonly number[], random: Hex, slot: number) => rarityOf(weights, slotRoll(random, slot));

/** The roll range each rarity covers, for the "flip any card" table. */
export function rollRanges(weights: readonly number[]) {
  let acc = 0;
  return weights.map((w) => {
    const r = { from: acc, to: acc + w - 1 };
    acc += w;
    return r;
  });
}
