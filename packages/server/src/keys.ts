/* Server keys: generated once, stored 0600 under data/, never printed (only the address is shown).
 *  - relay.key: buys packs for x402 payers and pays their Entropy fee from Goral's sponsor fund (no ETH needed).
 *  - agent.key: the chat agent's own wallet, which can gift a pack over x402 inside a daily budget.
 *  - facilitator.key: the local x402 facilitator that settles USDC payments on chain.
 * Keys are separate per network (data/fork/*.key, data/mainnet/*.key).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import type { Hex } from 'viem';
import { dataDir, network } from './chain.ts';

/** Keys live per network (data/fork/, data/mainnet/): the fork signs with chain id 8453, so a fork key must never be
 * the key that holds money on Base. */
export function loadKey(name: string, envFile?: string): PrivateKeyAccount {
  const p = envFile || resolve(dataDir(), network(), `${name}.key`);
  if (!existsSync(p)) {
    mkdirSync(resolve(p, '..'), { recursive: true });
    writeFileSync(p, generatePrivateKey(), { mode: 0o600 });
  }
  chmodSync(p, 0o600);
  return privateKeyToAccount(readFileSync(p, 'utf8').trim() as Hex);
}

export const relayKey = () => loadKey('relay', process.env.GORAL_RELAY_KEY_FILE);
export const agentKey = () => loadKey('agent', process.env.GORAL_AGENT_KEY_FILE);
export const facilitatorKey = () => loadKey('facilitator', process.env.GORAL_FACILITATOR_KEY_FILE);
