/* Prints an ABI-encoded VRF proof for Foundry's ffi (fork tests only): the tests fulfill through Chainlink's real
 * VRFCoordinatorV2_5 with a proving key they registered on the fork, so the coordinator verifies a real proof.
 *   tsx src/vrf-cli.ts <skHex> <preSeedDec> <blockHashHex> <nonceDec>
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { encodeAbiParameters, type Hex } from 'viem';
import { actualSeed, prove } from './vrf.ts';

const [skHex, preSeed, blockHash, nonce] = process.argv.slice(2);
if (!skHex || !preSeed || !blockHash || !nonce) throw new Error('usage: vrf-cli <skHex> <preSeed> <blockHash> <nonce>');
// the proof is over the actual seed; the struct's `seed` field carries the preSeed (the coordinator rebuilds the rest)
const p = { ...prove(BigInt(skHex), actualSeed(BigInt(preSeed), blockHash as Hex), BigInt(nonce)), seed: BigInt(preSeed) };
process.stdout.write(
  encodeAbiParameters(
    [{ type: 'tuple', components: [
      { name: 'pk', type: 'uint256[2]' }, { name: 'gamma', type: 'uint256[2]' }, { name: 'c', type: 'uint256' }, { name: 's', type: 'uint256' },
      { name: 'seed', type: 'uint256' }, { name: 'uWitness', type: 'address' }, { name: 'cGammaWitness', type: 'uint256[2]' },
      { name: 'sHashWitness', type: 'uint256[2]' }, { name: 'zInv', type: 'uint256' }] }],
    [p],
  ),
);
