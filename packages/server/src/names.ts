/* Basenames: the .base.eth name for an address, read on Base and checked both ways.
 * Reverse: ENSIP-19's L2ReverseRegistrar.nameForAddr, falling back to the Basenames L2 Resolver's reverse node
 * (<addr>.80002105.reverse). Forward check: the name's resolver must point back to the same address, or no name is
 * shown. Addresses were read on Base mainnet on Nov 26 2026 (jesse.base.eth ↔ 0x2211…7DA9).
 * Reused from Orak Base. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { getAddress, namehash, parseAbi, zeroAddress, type Address } from 'viem';
import { publicClient } from './chain.ts';

export const BASE_REGISTRY: Address = '0xB94704422c2a1E396835A571837Aa5AE53285a95';
export const L2_RESOLVER: Address = '0xC6d566A56A1aFf6508b41f6c90ff131615583BCD';
export const L2_REVERSE_REGISTRAR: Address = '0x0000000000D8e504002cC26E3Ec46D81971C1664';

const registryAbi = parseAbi(['function resolver(bytes32 node) view returns (address)']);
const resolverAbi = parseAbi(['function addr(bytes32 node) view returns (address)', 'function name(bytes32 node) view returns (string)', 'function text(bytes32 node, string key) view returns (string)']);
const reverseAbi = parseAbi(['function nameForAddr(address addr) view returns (string)']);

export interface Basename { address: Address; name: string | null; avatar: string | null }

const cache = new Map<string, { at: number; v: Basename }>();

export async function basename(address: Address): Promise<Basename> {
  const a = getAddress(address);
  const hit = cache.get(a);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v;
  const c = publicClient();
  let name = await c.readContract({ address: L2_REVERSE_REGISTRAR, abi: reverseAbi, functionName: 'nameForAddr', args: [a] }).catch(() => '');
  if (!name) name = await c.readContract({ address: L2_RESOLVER, abi: resolverAbi, functionName: 'name', args: [namehash(`${a.slice(2).toLowerCase()}.80002105.reverse`)] }).catch(() => '');
  let v: Basename = { address: a, name: null, avatar: null };
  if (name) {
    const node = namehash(name);
    const resolver = await c.readContract({ address: BASE_REGISTRY, abi: registryAbi, functionName: 'resolver', args: [node] }).catch(() => zeroAddress);
    const r = resolver === zeroAddress ? L2_RESOLVER : resolver;
    const fwd = await c.readContract({ address: r, abi: resolverAbi, functionName: 'addr', args: [node] }).catch(() => zeroAddress);
    if (getAddress(fwd) === a) {
      const avatar = await c.readContract({ address: r, abi: resolverAbi, functionName: 'text', args: [node, 'avatar'] }).catch(() => '');
      v = { address: a, name, avatar: /^https:\/\//.test(avatar) ? avatar : null };
    }
  }
  cache.set(a, { at: Date.now(), v });
  return v;
}

/** Forward resolution for gifting: "nick.base.eth" (or "nick", taken as nick.base.eth) to its address, via the Base
 * registry's resolver. Returns null when the name has no address. */
export async function resolveName(name: string): Promise<Address | null> {
  const n = name.trim().toLowerCase();
  const full = n.includes('.') ? n : `${n}.base.eth`;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.eth$/.test(full)) return null;
  const c = publicClient();
  const node = namehash(full);
  const resolver = await c.readContract({ address: BASE_REGISTRY, abi: registryAbi, functionName: 'resolver', args: [node] }).catch(() => zeroAddress);
  if (!resolver || resolver === zeroAddress) return null;
  const a = await c.readContract({ address: resolver, abi: resolverAbi, functionName: 'addr', args: [node] }).catch(() => zeroAddress);
  return a && a !== zeroAddress ? getAddress(a) : null;
}
