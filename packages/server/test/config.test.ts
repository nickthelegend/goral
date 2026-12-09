// Copyright (c) 2026 Nivesh Gajengi. MIT License.
// Server configuration that decides where money could move: the RPC, the per-network key files and the agent's tools.
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLocalRpc, rpcUrl } from '../src/chain.ts';
import { loadKey } from '../src/keys.ts';
import { TOOLS } from '../src/agent.ts';

afterEach(() => vi.unstubAllEnvs());

describe('RPC', () => {
  it('defaults to the local fork, and to Base mainnet only when the network says mainnet', () => {
    vi.stubEnv('GORAL_RPC', '');
    vi.stubEnv('GORAL_NETWORK', 'fork');
    expect(rpcUrl()).toBe('http://127.0.0.1:8783');
    vi.stubEnv('GORAL_NETWORK', 'mainnet');
    expect(rpcUrl()).toBe('https://mainnet.base.org');
  });
  it('treats only loopback and the compose service names as local', () => {
    for (const u of ['http://127.0.0.1:8783', 'http://localhost:8545/', 'http://[::1]:8783', 'http://anvil:8545', 'http://chain:8545']) {
      vi.stubEnv('GORAL_RPC', u);
      expect(isLocalRpc(), u).toBe(true);
    }
    for (const u of ['https://mainnet.base.org', 'https://localhost.evil.example', 'http://127.0.0.1.example.com:8545']) {
      vi.stubEnv('GORAL_RPC', u);
      expect(isLocalRpc(), u).toBe(false);
    }
  });
});

describe('keys', () => {
  it('creates a key file once with owner-only permissions and returns the same account after that', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'goral-key-')), 'relay.key');
    const first = loadKey('relay', file);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, 'utf8').trim()).toMatch(/^0x[0-9a-f]{64}$/);
    expect(loadKey('relay', file).address).toBe(first.address);
  });
});

describe('agent tools', () => {
  it('have unique names, a description each and an object input schema', () => {
    const names = TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of TOOLS) {
      expect(t.description?.length ?? 0, t.name).toBeGreaterThan(20);
      expect((t.input_schema as { type: string }).type, t.name).toBe('object');
    }
  });
  it("prepares rips and gifts for the user's wallet; the one paying tool spends only the agent's own wallet over x402", () => {
    const names = TOOLS.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['prepare_rip', 'prepare_gift', 'sell_quote', 'verify_card']));
    expect(names.join(' ')).not.toMatch(/send|transfer|sign|withdraw/i);
    const paying = TOOLS.find((t) => t.name === 'gift_pack')!;
    expect(paying.description).toMatch(/YOUR OWN agent wallet/);
    expect(paying.description).toMatch(/x402/);
  });
});
