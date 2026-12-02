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
