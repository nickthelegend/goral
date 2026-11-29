/* Goral MCP server: any agent (Claude Desktop, Claude Code, Cursor…) can read Goral's packs, odds and binders, verify a
 * card from its Chainlink VRF proof, and, with its own wallet and an explicit opt-in, rip a pack over x402.
 *   GORAL_URL            the Goral server (default http://127.0.0.1:8780)
 *   GORAL_MCP_KEY_FILE   a file with the agent wallet's private key (0600); without it goral_rip says Setup required
 *   GORAL_MCP_ALLOW_RIP=1  the opt-in that lets this agent spend USDC on packs (default off)
 *   GORAL_MCP_DAILY_USD  daily cap for rips from this process (default 3)
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getAddress, isAddress, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ExactEvmScheme as ClientScheme } from '@x402/evm/exact/client';
import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from '@x402/fetch';

const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] });
const fail = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: (e as Error).message }] });
const ATTEST = 'adult-not-us-allowed';

export function createMcp(opts: { url?: string; fetchImpl?: typeof fetch } = {}) {
  const url = (opts.url || process.env.GORAL_URL || 'http://127.0.0.1:8780').replace(/\/$/, '');
  const f = opts.fetchImpl ?? fetch;
  const get = async (path: string) => {
    const r = await f(`${url}${path}`);
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((b as { error?: string }).error || `Goral server answered HTTP ${r.status}`);
    return b;
  };
  let spent = 0;
  let day = new Date().toISOString().slice(0, 10);
  const mcp = new McpServer({ name: 'goral', version: '0.1.0' });

  mcp.registerTool('goral_packs', { description: 'Every Goral pack series on Base: stock, live Chainlink price, pack price, cards per pack, published expected value, top rarity, and whether the vault covers it.', inputSchema: {} }, async () => {
    try {
      const { packs } = (await get('/api/packs')) as { packs: { id: number; name: string; stock: { symbol: string; priceUsd: number }; priceUsd: number; cards: number; evBps: number; rarities: { name: string; mult: number; oneIn: number }[]; reserve: { canBuy: boolean; packsCovered: number } }[] };
      return text(packs.map((p) => ({ series: p.id, name: p.name, stock: p.stock.symbol, stockUsd: p.stock.priceUsd, packUsd: p.priceUsd, cards: p.cards, evPct: p.evBps / 100, top: `${p.rarities[7]!.name} ${p.rarities[7]!.mult}x, 1 in ${p.rarities[7]!.oneIn}`, onSale: p.reserve.canBuy, packsCovered: p.reserve.packsCovered })));
    } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_odds', { description: 'The frozen on-chain odds of one series: every rarity, its chance, multiplier, dollar value and stock units per card, plus the odds hash.', inputSchema: { series: z.number().int().nonnegative() } }, async ({ series }) => {
    try {
      const { packs } = (await get('/api/packs')) as { packs: { id: number; name: string; evBps: number; oddsHash: string; rarities: unknown[] }[] };
      const p = packs.find((x) => x.id === series);
      if (!p) throw new Error(`No series ${series}`);
      return text({ series, name: p.name, evPct: p.evBps / 100, oddsHash: p.oddsHash, rarities: p.rarities });
    } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_binder', { description: "A wallet's Goral cards on Base with the stock inside each and its live value.", inputSchema: { address: z.string() } }, async ({ address }) => {
    try {
      if (!isAddress(address)) throw new Error('Not an address');
      return text(await get(`/api/binder/${getAddress(address)}`));
    } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_verify_card', { description: "Flip any card: re-check its Chainlink VRF proof from the coordinator's request and the fulfillment, recompute the random word and the roll against the frozen odds; returns match true/false with every input.", inputSchema: { card_id: z.number().int().positive() } }, async ({ card_id }) => {
    try { return text(await get(`/api/card/${card_id}/verify`)); } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_recent_pulls', { description: 'The latest packs opened on chain, with the best card in each and the buyer (Basename when set).', inputSchema: {} }, async () => {
    try { return text(await get('/api/feed')); } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_leaderboards', { description: 'Top pulls by multiplier, top binders by live Chainlink value, most packs ripped and most-reacted pulls, all from on-chain events.', inputSchema: {} }, async () => {
    try { return text(await get('/api/leaderboards')); } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_gifts', { description: "Sealed packs and time-locked cards waiting for a wallet, and what it has sent (with unlock times).", inputSchema: { address: z.string() } }, async ({ address }) => {
    try {
      if (!isAddress(address)) throw new Error('Not an address');
      return text(await get(`/api/gifts/${getAddress(address)}`));
    } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_sell_quote', { description: "What a card would sell for in USDC right now: KyberSwap's quote for its stock and the minimum Goral.sellCard would enforce. Read-only; the holder signs the sale.", inputSchema: { card_id: z.number().int().positive() } }, async ({ card_id }) => {
    try {
      const r = await f(`${url}/api/sell/${card_id}/quote`, { headers: { 'x-goral-attest': 'adult-not-us-allowed' } });
      const b = (await r.json().catch(() => ({}))) as { error?: string; router?: string; data?: string };
      if (!r.ok) throw new Error(b.error || `HTTP ${r.status}`);
      const { data: _calldata, ...rest } = b;
      void _calldata;
      return text(rest);
    } catch (e) { return fail(e); }
  });

  mcp.registerTool('goral_rip', { description: "Rip one pack, paid in USDC over x402 from THIS agent's own wallet (GORAL_MCP_KEY_FILE). Cards go to `to` (default: the agent's wallet). Requires GORAL_MCP_ALLOW_RIP=1, an 18+/not-US/allowed operator, and stays under GORAL_MCP_DAILY_USD.", inputSchema: { series: z.number().int().nonnegative(), to: z.string().optional() } }, async ({ series, to }) => {
    try {
      const keyFile = process.env.GORAL_MCP_KEY_FILE;
      if (!keyFile || !existsSync(keyFile)) throw new Error('Setup required: GORAL_MCP_KEY_FILE (a file with this agent wallet\'s key) is not set.');
      if (process.env.GORAL_MCP_ALLOW_RIP !== '1') throw new Error('Ripping is off: set GORAL_MCP_ALLOW_RIP=1 to let this agent spend USDC on packs.');
      const account = privateKeyToAccount(readFileSync(keyFile, 'utf8').trim() as Hex);
      const today = new Date().toISOString().slice(0, 10);
      if (today !== day) { day = today; spent = 0; }
      const cap = Math.round(Number(process.env.GORAL_MCP_DAILY_USD || '3') * 1e6);
      const pay = wrapFetchWithPaymentFromConfig(f, {
        schemes: [{ network: 'eip155:8453', client: new ClientScheme(account) }],
        paymentRequirementsSelector: (_v: number, reqs: { network: string; amount: string }[]) => {
          const r = reqs.find((x) => x.network === 'eip155:8453');
          if (!r) throw new Error('The seller does not take USDC on Base');
          if (spent + Number(r.amount) > cap) throw new Error(`Daily cap reached ($${(spent / 1e6).toFixed(2)} of $${(cap / 1e6).toFixed(2)})`);
          spent += Number(r.amount);
          return r;
        },
      } as never);
      const dest = to && isAddress(to) ? getAddress(to) : account.address;
      const r = await pay(`${url}/x402/rip/${series}?to=${dest}`, { headers: { 'x-goral-attest': ATTEST } });
      const body = await r.json().catch(() => ({}));
      if (r.status !== 200) throw new Error(`Goral answered HTTP ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);
      const h = r.headers.get('payment-response');
      return text({ ...(body as object), payment: h ? decodePaymentResponseHeader(h) : null, from: account.address });
    } catch (e) { return fail(e); }
  });
  return mcp;
}
