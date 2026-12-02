/* Which Base Goral talks to, and the clients for it.
 *  - GORAL_NETWORK=fork (default): a base-anvil fork of Base mainnet at GORAL_RPC (default http://127.0.0.1:8783).
 *  - GORAL_NETWORK=mainnet: Base mainnet (GORAL_RPC, default https://mainnet.base.org).
 * The deployment (contract address, block, provider) is read from deployments/<network>.json, written by
 * scripts/deploy.ts. Without it every chain route answers "Setup required".
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPublicClient, createWalletClient, http, type Account, type Address, type Hex } from "viem";
import { base } from 'viem/chains';

export type Network = 'fork' | 'mainnet';
export function network(): Network {
  const name = process.env.GORAL_NETWORK ?? 'fork';
  if (name === 'fork' || name === 'mainnet') return name;
  throw new Error(`Unsupported GORAL_NETWORK: ${name}. Configure fork or mainnet.`);
}
export const rpcUrl = () => process.env.GORAL_RPC || (network() === 'mainnet' ? 'https://mainnet.base.org' : 'http://127.0.0.1:8783');
/** Fork-only helpers (funding a test wallet, our own Entropy provider) refuse anything but a local node. */
export const isLocalRpc = () => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\]|anvil|chain)(:\d+)?(\/|$)/.test(rpcUrl()); // `chain` = the Docker fork service

export const ROOT = resolve(import.meta.dirname, '../../..');
export const dataDir = () => process.env.GORAL_DATA || resolve(ROOT, 'packages/server/data');

export interface Deployment {
  network: Network;
  chainId: number;
  goral: Address;
  circles: Address;
  social: Address;
  renderer: Address;
  badges?: Address;
  market?: Address;
  deployBlock: number;
  owner: Address;
  /** Chainlink VRF v2.5: on the fork, forkKey = our own proving key registered on the real coordinator */
  vrf: { coordinator: Address; keyHash: Hex; subId: string; forkKey: boolean };
  series: { id: number; stock: string; name: string }[];
  sets: { id: number; name: string; stocks: string[] }[];
  deployedAt: string;
  txs: Record<string, string>;
}

export function deploymentPath(n: Network = network()) {
  return process.env.GORAL_DEPLOYMENT || resolve(ROOT, `deployments/${n}.json`);
}

export function deployment(): Deployment | null {
  const p = deploymentPath();
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, 'utf8')) as Deployment;
}

const makePublic = () => createPublicClient({ chain: base, transport: http(rpcUrl(), { retryCount: 3, timeout: 120_000 }), batch: { multicall: true } });
let pub: ReturnType<typeof makePublic> | undefined;
export function publicClient(): ReturnType<typeof makePublic> {
  if (!pub) pub = makePublic();
  return pub;
}

export function walletClient(account: Account) {
  return createWalletClient({ account, chain: base, transport: http(rpcUrl(), { timeout: 120_000 }) });
}
