import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMcp } from '../src/server.ts';

let client: Client;
let server: ReturnType<typeof createMcp>;

beforeEach(async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  server = createMcp();
  client = new Client({ name: 'goral-test', version: '1' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
});

afterEach(async () => {
  await client.close();
  await server.close();
  vi.unstubAllEnvs();
});

it('advertises the collector and verification tools over MCP', async () => {
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining([
    'goral_packs', 'goral_odds', 'goral_binder', 'goral_verify_card', 'goral_recent_pulls',
    'goral_leaderboards', 'goral_gifts', 'goral_sell_quote', 'goral_rip',
  ]));
});

it('rejects a malformed binder address locally', async () => {
  const result = await client.callTool({ name: 'goral_binder', arguments: { address: 'invalid' } });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: 'Not an address' }]);
});

it('explains the wallet setup needed for an unfunded agent', async () => {
  vi.stubEnv('GORAL_MCP_KEY_FILE', '');
  const result = await client.callTool({ name: 'goral_rip', arguments: { series: 0 } });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: expect.stringContaining('Setup required: GORAL_MCP_KEY_FILE') }]);
});

it('refuses to spend without the explicit opt-in, even with a funded key file', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { generatePrivateKey } = await import('viem/accounts');
  const file = join(mkdtempSync(join(tmpdir(), 'goral-mcp-')), 'agent.key');
  writeFileSync(file, generatePrivateKey(), { mode: 0o600 });
  vi.stubEnv('GORAL_MCP_KEY_FILE', file);
  vi.stubEnv('GORAL_MCP_ALLOW_RIP', '');
  const result = await client.callTool({ name: 'goral_rip', arguments: { series: 0 } });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: expect.stringContaining('GORAL_MCP_ALLOW_RIP=1') }]);
});

it("passes the Goral server's own error message to the agent", async () => {
  // a server that answers like Goral does when the chain can't be read
  const goral = (async () => new Response(JSON.stringify({ error: 'Setup required: the fork is not running' }), { status: 503 })) as typeof fetch;
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const s2 = createMcp({ url: 'http://goral.test', fetchImpl: goral });
  const c2 = new Client({ name: 'goral-test-2', version: '1' });
  await s2.connect(st); await c2.connect(ct);
  const result = await c2.callTool({ name: 'goral_packs', arguments: {} });
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: 'text', text: 'Setup required: the fork is not running' }]);
  await c2.close(); await s2.close();
});
