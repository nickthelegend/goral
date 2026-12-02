/* Server unit tests that need no chain: the geo/age gate, the paymaster's call decoding, the Anthropic key reader.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { encodeFunctionData, parseAbi } from 'viem';
import { ATTEST, DEFAULT_BLOCKED, geoGate } from '../src/geo.ts';
import { network } from '../src/chain.ts';
import { callTargets } from '../src/paymaster.ts';
import { anthropicKey } from '../src/agent.ts';

const app = new Hono();
app.post('/rip', geoGate(), (c) => c.json({ ok: true }));
const rip = (h: Record<string, string>) => app.request('/rip', { method: 'POST', headers: h });

afterEach(() => vi.unstubAllEnvs());

it('refuses an unconfigured network before opening a wallet', () => {
  vi.stubEnv('GORAL_NETWORK', 'sepolia');
  expect(network).toThrow('Unsupported GORAL_NETWORK');
});

describe('geo and age gate', () => {
  it('refuses US visitors and US territories with 451', async () => {
    for (const cc of ['US', 'PR', 'GU']) expect((await rip({ 'cf-ipcountry': cc, 'x-goral-attest': ATTEST })).status).toBe(451);
  });
  it('refuses the default gambling/sanctions list', async () => {
    for (const cc of ['GB', 'BE', 'NL', 'KR', 'RU']) expect((await rip({ 'x-vercel-ip-country': cc, 'x-goral-attest': ATTEST })).status).toBe(451);
    expect(DEFAULT_BLOCKED).toContain('US');
  });
  it('needs the buyer statement even from an allowed country', async () => {
    expect((await rip({ 'cf-ipcountry': 'IN' })).status).toBe(451);
    expect((await rip({ 'cf-ipcountry': 'IN', 'x-goral-attest': ATTEST })).status).toBe(200);
  });
  it('refuses a request with no country when GORAL_REQUIRE_COUNTRY=1, and everything when sales are off', async () => {
    process.env.GORAL_REQUIRE_COUNTRY = '1';
    expect((await rip({ 'x-goral-attest': ATTEST })).status).toBe(451);
    delete process.env.GORAL_REQUIRE_COUNTRY;
    process.env.GORAL_SALES = 'off';
    expect((await rip({ 'cf-ipcountry': 'IN', 'x-goral-attest': ATTEST })).status).toBe(503);
    delete process.env.GORAL_SALES;
  });
  it('requires the configured edge on a hosted origin', async () => {
    vi.stubEnv('GORAL_NETWORK', 'mainnet');
    for (const country of ['XX', 'T1', '']) {
      expect((await rip({ 'cf-ipcountry': country, 'x-goral-attest': ATTEST })).status).toBe(451);
    }
    expect((await rip({ 'x-goral-country': 'IN', 'x-goral-attest': ATTEST })).status).toBe(451);
    vi.stubEnv('GORAL_COUNTRY_EDGE', 'vercel');
    expect((await rip({ 'x-vercel-ip-country': 'IN', 'x-goral-attest': ATTEST })).status).toBe(200);
  });
  it('adds extra countries from GORAL_BLOCKED_COUNTRIES', async () => {
    process.env.GORAL_BLOCKED_COUNTRIES = 'in, br';
    expect((await rip({ 'cf-ipcountry': 'BR', 'x-goral-attest': ATTEST })).status).toBe(451);
    delete process.env.GORAL_BLOCKED_COUNTRIES;
  });
});

describe('paymaster call decoding', () => {
  const abi = parseAbi(['function execute(address target, uint256 value, bytes data)', 'function executeBatch((address target, uint256 value, bytes data)[] calls)']);
  it('reads the targets of execute and executeBatch', () => {
    const a = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
    const b = '0x000000000000000000000000000000000000dEaD';
    expect(callTargets(encodeFunctionData({ abi, functionName: 'execute', args: [a, 0n, '0x'] }))).toEqual([a]);
    expect(callTargets(encodeFunctionData({ abi, functionName: 'executeBatch', args: [[{ target: a, value: 0n, data: '0x' }, { target: b, value: 0n, data: '0x' }]] }))).toEqual([a, '0x000000000000000000000000000000000000dEaD']);
  });
});

describe('anthropic key', () => {
  it('reads ANTHROPIC_API_KEY from the file GORAL_ANTHROPIC_ENV points at', () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    const d = mkdtempSync(join(tmpdir(), 'goral-'));
    writeFileSync(join(d, 'a.env'), 'export ANTHROPIC_API_KEY="test-not-a-key"\n');
    process.env.GORAL_ANTHROPIC_ENV = join(d, 'a.env');
    expect(anthropicKey()).toBe('test-not-a-key');
    process.env.GORAL_ANTHROPIC_ENV = join(d, 'missing.env');
    expect(anthropicKey()).toBeNull();
    if (saved) process.env.ANTHROPIC_API_KEY = saved;
  });
});
