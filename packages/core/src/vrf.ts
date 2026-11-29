/* Chainlink VRF v2.5, reproduced off chain.
 *
 * verify*: what "Flip any card" uses. From the coordinator's own events and the fulfillment transaction, anyone can
 * re-check the VRF proof against the proving key, recompute the output, then the random word, then every card.
 *
 * prove: what the fork keeper uses. Chainlink's nodes don't watch a local fork, so on the fork Goral registers its own
 * proving key on Chainlink's real VRFCoordinatorV2_5 (impersonating the coordinator's owner, fork only) and fulfills
 * requests with real proofs. The coordinator verifies every proof on chain exactly as it does for Chainlink's nodes.
 *
 * The math mirrors smartcontractkit/chainlink contracts/src/v0.8/vrf/VRF.sol:
 *   H = hashToCurve(pk, seed)            fieldHash(keccak(1 ‖ pk ‖ seed)), retried as keccak(x) until on the curve,
 *                                         y chosen even
 *   gamma = sk·H,  u = k·G,  v = k·H
 *   c = keccak(2 ‖ H ‖ pk ‖ gamma ‖ v ‖ address(u)) mod n,   s = k − c·sk mod n
 *   witnesses: cGammaWitness = c·gamma, sHashWitness = s·H, zInv = 1 / z of VRF.sol's projective sum
 *   output = keccak(abi.encode(3, gamma)),  word[i] = keccak(abi.encode(output, i))
 * and the coordinator's seed: actualSeed = keccak(abi.encodePacked(preSeed, blockhash(requestBlock))).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { secp256k1 } from '@noble/curves/secp256k1';
import { encodeAbiParameters, encodePacked, getAddress, keccak256, toHex, type Address, type Hex } from 'viem';

const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const Pt = secp256k1.ProjectivePoint;
type Point = InstanceType<typeof Pt>;

const mod = (a: bigint, m: bigint) => ((a % m) + m) % m;
function pow(b: bigint, e: bigint, m: bigint) {
  let r = 1n;
  b = mod(b, m);
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
}
const inv = (a: bigint, m: bigint) => pow(a, m - 2n, m);
const u256 = (h: Hex) => BigInt(h);
const enc256 = (xs: bigint[]) => encodePacked(xs.map(() => 'uint256' as const), xs);

export interface VrfProof {
  pk: [bigint, bigint];
  gamma: [bigint, bigint];
  c: bigint;
  s: bigint;
  seed: bigint;
  uWitness: Address;
  cGammaWitness: [bigint, bigint];
  sHashWitness: [bigint, bigint];
  zInv: bigint;
}

const xy = (p: Point): [bigint, bigint] => {
  const a = p.toAffine();
  return [a.x, a.y];
};
const pointAddress = (p: Point): Address => {
  const [x, y] = xy(p);
  return getAddress(`0x${keccak256(enc256([x, y])).slice(26)}`);
};

function fieldHash(b: Hex): bigint {
  let x = u256(keccak256(b));
  while (x >= P) x = u256(keccak256(enc256([x])));
  return x;
}

function candidate(b: Hex): [bigint, bigint] {
  const x = fieldHash(b);
  const ySq = mod(x * x * x + 7n, P);
  let y = pow(ySq, (P + 1n) / 4n, P);
  if (y % 2n === 1n) y = P - y;
  return [x, y];
}

const onCurve = ([x, y]: [bigint, bigint]) => mod(y * y, P) === mod(x * x * x + 7n, P);

/** VRF.sol hashToCurve: try-and-increment from keccak(1 ‖ pk ‖ seed). */
export function hashToCurve(pk: [bigint, bigint], seed: bigint): [bigint, bigint] {
  let rv = candidate(enc256([1n, pk[0], pk[1], seed]));
  while (!onCurve(rv)) rv = candidate(enc256([rv[0]]));
  return rv;
}

/** VRF.sol scalarFromCurvePoints. */
export function scalarFromCurvePoints(h: [bigint, bigint], pk: [bigint, bigint], gamma: [bigint, bigint], uWitness: Address, v: [bigint, bigint]): bigint {
  return u256(keccak256(encodePacked(['uint256', 'uint256[2]', 'uint256[2]', 'uint256[2]', 'uint256[2]', 'address'], [2n, h, pk, gamma, v, uWitness])));
}

/** VRF.sol projectiveECAdd, returning the z the contract checks zInv against. */
function projectiveZ(p: [bigint, bigint], q: [bigint, bigint]): bigint {
  const sub = (x1: bigint, z1: bigint, x2: bigint, z2: bigint): [bigint, bigint] => [mod(z2 * x1 + (P - x2) * z1, P), mod(z1 * z2, P)];
  const mul = (x1: bigint, z1: bigint, x2: bigint, z2: bigint): [bigint, bigint] => [mod(x1 * x2, P), mod(z1 * z2, P)];
  const [px, py] = p;
  const [qx, qy] = q;
  const lx = mod(qy + P - py, P);
  const lz = mod(qx + P - px, P);
  let [sx, dx] = mul(lx, lz, lx, lz);
  [sx, dx] = sub(sx, dx, px, 1n);
  [sx, dx] = sub(sx, dx, qx, 1n);
  let [sy, dy] = sub(px, 1n, sx, dx);
  [sy, dy] = mul(sy, dy, lx, lz);
  [sy, dy] = sub(sy, dy, py, 1n);
  return dx !== dy ? mod(dx * dy, P) : dx;
}

export const vrfOutput = (gamma: [bigint, bigint]) => u256(keccak256(encodeAbiParameters([{ type: 'uint256' }, { type: 'uint256[2]' }], [3n, gamma])));
export const randomWord = (output: bigint, i: number) => u256(keccak256(encodeAbiParameters([{ type: 'uint256' }, { type: 'uint256' }], [output, BigInt(i)])));
export const actualSeed = (preSeed: bigint, blockHash: Hex) => u256(keccak256(encodePacked(['uint256', 'bytes32'], [preSeed, blockHash])));
export const keyHashOf = (pk: [bigint, bigint]) => keccak256(encodeAbiParameters([{ type: 'uint256[2]' }], [pk]));
export const requestIdOf = (keyHash: Hex, preSeed: bigint) => u256(keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }], [keyHash, preSeed])));

export function publicKeyOf(sk: bigint): [bigint, bigint] {
  return xy(Pt.BASE.multiply(sk));
}

/** A proof for `seed` (the coordinator's actual seed) that VRFCoordinatorV2_5 accepts. `nonce` must be secret and fresh. */
export function prove(sk: bigint, seed: bigint, nonce: bigint): VrfProof {
  const pk = publicKeyOf(sk);
  const h = hashToCurve(pk, seed);
  const H = Pt.fromAffine({ x: h[0], y: h[1] });
  const gammaP = H.multiply(sk);
  const k = mod(nonce, N - 1n) + 1n;
  const u = Pt.BASE.multiply(k);
  const v = H.multiply(k);
  const gamma = xy(gammaP);
  const c = mod(scalarFromCurvePoints(h, pk, gamma, pointAddress(u), xy(v)), N);
  const s = mod(k - c * sk, N);
  const cGamma = xy(gammaP.multiply(c));
  const sHash = xy(H.multiply(s));
  const zInv = inv(projectiveZ(cGamma, sHash), P);
  return { pk, gamma, c, s, seed, uWitness: pointAddress(u), cGammaWitness: cGamma, sHashWitness: sHash, zInv };
}

/** The checks VRF.sol makes, off chain: u = c·pk + s·G, v = c·gamma + s·H, and c = hash(H, pk, gamma, u, v).
 * `seed` is the actual seed the proof is over; for a coordinator proof pass actualSeed(proof.seed, blockhash). */
export function verifyProof(p: VrfProof, seed: bigint = p.seed): { ok: boolean; output: bigint; why?: string } {
  try {
    const pk = Pt.fromAffine({ x: p.pk[0], y: p.pk[1] });
    const gamma = Pt.fromAffine({ x: p.gamma[0], y: p.gamma[1] });
    const h = hashToCurve(p.pk, seed);
    const H = Pt.fromAffine({ x: h[0], y: h[1] });
    const sG = p.s === 0n ? Pt.ZERO : Pt.BASE.multiply(p.s);
    const u = pk.multiply(p.c).add(sG);
    if (pointAddress(u) !== getAddress(p.uWitness)) return { ok: false, output: 0n, why: 'uWitness does not match c·pk + s·G' };
    const v = gamma.multiply(p.c).add(p.s === 0n ? Pt.ZERO : H.multiply(p.s));
    const c = mod(scalarFromCurvePoints(h, p.pk, p.gamma, p.uWitness, xy(v)), N);
    if (c !== p.c) return { ok: false, output: 0n, why: 'c does not match the hash of the curve points' };
    return { ok: true, output: vrfOutput(p.gamma) };
  } catch (e) {
    return { ok: false, output: 0n, why: (e as Error).message };
  }
}

/** ABI of the coordinator pieces Goral's tools touch (Proof and RequestCommitmentV2Plus as in VRFCoordinatorV2_5.sol). */
export const vrfCoordinatorAbi = [
  { type: 'function', name: 'fulfillRandomWords', stateMutability: 'nonpayable', inputs: [
    { name: 'proof', type: 'tuple', components: [
      { name: 'pk', type: 'uint256[2]' }, { name: 'gamma', type: 'uint256[2]' }, { name: 'c', type: 'uint256' }, { name: 's', type: 'uint256' },
      { name: 'seed', type: 'uint256' }, { name: 'uWitness', type: 'address' }, { name: 'cGammaWitness', type: 'uint256[2]' },
      { name: 'sHashWitness', type: 'uint256[2]' }, { name: 'zInv', type: 'uint256' }] },
    { name: 'rc', type: 'tuple', components: [
      { name: 'blockNum', type: 'uint64' }, { name: 'subId', type: 'uint256' }, { name: 'callbackGasLimit', type: 'uint32' },
      { name: 'numWords', type: 'uint32' }, { name: 'sender', type: 'address' }, { name: 'extraArgs', type: 'bytes' }] },
    { name: 'onlyPremium', type: 'bool' }], outputs: [{ name: 'payment', type: 'uint96' }] },
  { type: 'function', name: 'registerProvingKey', stateMutability: 'nonpayable', inputs: [{ name: 'publicProvingKey', type: 'uint256[2]' }, { name: 'maxGas', type: 'uint64' }], outputs: [] },
  { type: 'function', name: 'createSubscription', stateMutability: 'nonpayable', inputs: [], outputs: [{ name: 'subId', type: 'uint256' }] },
  { type: 'function', name: 'addConsumer', stateMutability: 'nonpayable', inputs: [{ name: 'subId', type: 'uint256' }, { name: 'consumer', type: 'address' }], outputs: [] },
  { type: 'function', name: 'fundSubscriptionWithNative', stateMutability: 'payable', inputs: [{ name: 'subId', type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'getSubscription', stateMutability: 'view', inputs: [{ name: 'subId', type: 'uint256' }], outputs: [
    { name: 'balance', type: 'uint96' }, { name: 'nativeBalance', type: 'uint96' }, { name: 'reqCount', type: 'uint64' }, { name: 'subOwner', type: 'address' }, { name: 'consumers', type: 'address[]' }] },
  { type: 'function', name: 'owner', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'address' }] },
  { type: 'function', name: 's_provingKeys', stateMutability: 'view', inputs: [{ name: '', type: 'bytes32' }], outputs: [{ name: 'exists', type: 'bool' }, { name: 'maxGas', type: 'uint64' }] },
  { type: 'event', name: 'RandomWordsRequested', inputs: [
    { name: 'keyHash', type: 'bytes32', indexed: true }, { name: 'requestId', type: 'uint256', indexed: false }, { name: 'preSeed', type: 'uint256', indexed: false },
    { name: 'subId', type: 'uint256', indexed: true }, { name: 'minimumRequestConfirmations', type: 'uint16', indexed: false },
    { name: 'callbackGasLimit', type: 'uint32', indexed: false }, { name: 'numWords', type: 'uint32', indexed: false },
    { name: 'extraArgs', type: 'bytes', indexed: false }, { name: 'sender', type: 'address', indexed: true }] },
  { type: 'event', name: 'RandomWordsFulfilled', inputs: [
    { name: 'requestId', type: 'uint256', indexed: true }, { name: 'outputSeed', type: 'uint256', indexed: false }, { name: 'subId', type: 'uint256', indexed: true },
    { name: 'payment', type: 'uint96', indexed: false }, { name: 'nativePayment', type: 'bool', indexed: false }, { name: 'success', type: 'bool', indexed: false },
    { name: 'onlyPremium', type: 'bool', indexed: false }] },
] as const;

export const toHex32 = (x: bigint) => toHex(x, { size: 32 });
