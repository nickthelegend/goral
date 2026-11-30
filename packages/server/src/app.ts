/* Goral's HTTP server: the API the web app, the MCP server and other agents use.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { serveStatic } from '@hono/node-server/serve-static';
import { encodeFunctionData, erc20Abi, getAddress, parseEther, toHex, type Address } from 'viem';
import type Anthropic from '@anthropic-ai/sdk';
import { USDC, VRF, goralAbi } from '@goral/core';
import { ROOT, deployment, isLocalRpc, network, publicClient, rpcUrl } from './chain.ts';
import { EMOJI, SetupRequired, market, stats, binder, card, circles, club, clubs, dep, equityFeeds, feed, gifts, leaderboards, packCards, packs, priceHistory, sellQuote, verifyCard } from './reads.ts';
import { communityCoins, partnerStatus, stockRegistry } from './partners.ts';
import { mountShare } from './share.ts';
import { geoGate, ATTEST, blocked } from './geo.ts';
import { mountPaymaster, paymasterReady } from './paymaster.ts';
import { mountX402 } from './x402.ts';
import { agentKey, facilitatorKey, relayKey } from './keys.ts';
import { anthropicKey, runAgent, MODEL } from './agent.ts';
import { builderCode } from './rip.ts';
import { basename, resolveName } from './names.ts';

export function createApp(opts: { selfUrl: () => string; keeper?: { address: string } | null }) {
  const app = new Hono();
  app.use('/api/*', cors());
  app.onError((e, c) => {
    if (e instanceof SetupRequired) return c.json({ error: e.message, code: 'setup_required' }, 503);
    return c.json({ error: e.message.split('\n')[0] }, 500);
  });

  const relay = relayKey();
  const agent = agentKey();
  const fac = facilitatorKey();

  app.get('/api/health', async (c) => {
    const d = deployment();
    const block = await publicClient().getBlockNumber().catch(() => null);
    return c.json({
      ok: block != null, network: network(), chainId: 8453, rpc: isLocalRpc() ? `local fork (${rpcUrl()})` : rpcUrl().includes('mainnet.base.org') ? 'Base public RPC' : 'custom RPC', block: block?.toString() ?? null,
      goral: d?.goral ?? null, circles: d?.circles ?? null, badges: d?.badges ?? null, market: d?.market ?? null, social: d?.social ?? null, renderer: d?.renderer ?? null, deployBlock: d?.deployBlock ?? null,
      vrf: { coordinator: VRF.coordinator, keyHash: d?.vrf.keyHash ?? null, subId: d?.vrf.subId ?? null, fulfiller: d?.vrf.forkKey ? 'our own proving key on the real coordinator (fork only)' : 'Chainlink VRF nodes', docs: VRF.docs },
      builderCode: builderCode() ?? 'Setup required: BASE_BUILDER_CODE', builderCodeValue: builderCode(), paymaster: paymasterReady() ? 'CDP' : 'Setup required: CDP_API_KEY',
      agent: anthropicKey() ? { model: MODEL, wallet: agent.address } : 'Setup required: ANTHROPIC_API_KEY', x402: { relay: relay.address, facilitator: process.env.X402_FACILITATOR_URL ? 'hosted' : fac.address },
      keeper: opts.keeper?.address ?? null, attestHeader: ATTEST, blockedCountries: [...blocked()],
    });
  });

  app.get('/api/market', async (c) => c.json(await market()));
  app.get('/api/packs', async (c) => c.json({ packs: await packs() }));
  app.get('/api/binder/:address', async (c) => c.json(await binder(getAddress(c.req.param('address')))));
  app.get('/api/card/:id', async (c) => {
    const r = await card(Number(c.req.param('id')));
    return r ? c.json(r) : c.json({ error: 'No such card (or it was redeemed for its stock)' }, 404);
  });
  app.get('/api/card/:id/verify', async (c) => c.json(await verifyCard(Number(c.req.param('id')))));
  app.get('/api/price/:stock', async (c) => {
    const h = await priceHistory(c.req.param('stock').toUpperCase());
    return h ? c.json(h) : c.json({ error: `Unknown stock ${c.req.param('stock')}` }, 404);
  });
  const viewer = (v?: string) => (v && /^0x[0-9a-fA-F]{40}$/.test(v) ? getAddress(v) : undefined);
  app.get('/api/feed', async (c) => c.json({ pulls: await feed(Number(c.req.query('limit') || 24), viewer(c.req.query('viewer'))), emoji: EMOJI }));
  app.get('/api/stats', async (c) => c.json(await stats()));
  app.get('/api/leaderboards', async (c) => c.json(await leaderboards()));
  app.get('/api/feeds', async (c) => c.json({ feeds: await equityFeeds(), docs: 'https://docs.chain.link/data-feeds/price-feeds/addresses?network=base' }));
  app.get('/api/gifts/:address', async (c) => c.json(await gifts(getAddress(c.req.param('address')))));
  app.get('/api/clubs', async (c) => c.json({ clubs: await clubs() }));
  app.get('/api/club/:id', async (c) => {
    const r = await club(Number(c.req.param('id')));
    return r ? c.json(r) : c.json({ error: 'No such club' }, 404);
  });
  app.get('/api/circles', async (c) => c.json({ circles: await circles() }));
  app.get('/api/sell/:id/quote', geoGate(), async (c) => c.json(await sellQuote(Number(c.req.param('id')), c.req.query('slippageBps') ? Number(c.req.query('slippageBps')) : undefined)));
  app.get('/api/resolve/:name', async (c) => {
    const a = await resolveName(c.req.param('name'));
    return a ? c.json({ name: c.req.param('name'), address: a }) : c.json({ error: `${c.req.param('name')} has no address on Base` }, 404);
  });
  app.get('/api/partners', (c) => c.json({ partners: partnerStatus() }));
  app.get('/api/partners/basestonk/:stock', async (c) => c.json(await communityCoins(c.req.param('stock'))));
  app.get('/api/registry', async (c) => c.json(await stockRegistry()));
  app.get('/api/sets', async (c) => {
    const d = dep();
    const n = Number(await publicClient().readContract({ address: d.goral, abi: goralAbi, functionName: 'setCount' }));
    const sets = [];
    for (let i = 0; i < n; i++) sets.push({ id: i, ...((await publicClient().readContract({ address: d.goral, abi: goralAbi, functionName: 'setDef', args: [i] })) as object) });
    return c.json({ sets: JSON.parse(JSON.stringify(sets, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))) });
  });
  app.get('/api/name/:address', async (c) => c.json(await basename(getAddress(c.req.param('address')))));
  app.get('/api/pack/:id/cards', async (c) => c.json(await packCards(Number(c.req.param('id')))));
  app.get('/api/pack/:id', async (c) => {
    const p = await publicClient().readContract({ address: dep().goral, abi: goralAbi, functionName: 'pack', args: [BigInt(c.req.param('id'))] });
    return c.json(JSON.parse(JSON.stringify(p, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))));
  });

  // Rips need the US / gambling gate. The browser signs buyPack itself; this route checks the gate and hands back the
  // Builder Code so the wallet's transaction carries it.
  app.post('/api/rip/check', geoGate(), async (c) => c.json({ ok: true, builderCode: builderCode(), goral: dep().goral, usdc: USDC }));

  mountShare(app, opts.selfUrl);
  mountPaymaster(app);
  app.use('/x402/rip/*', geoGate()); // the gate runs before the 402 terms, so a blocked visitor is never asked to pay
  const x = mountX402(app, { relay, facilitatorKey: fac, agent, payTo: relay.address, priceUsd: Number(process.env.GORAL_PACK_USD || '1'), selfUrl: opts.selfUrl });

  app.post('/api/chat', geoGateReadsOk(), async (c) => {
    const body = await c.req.json<{ messages: Anthropic.MessageParam[]; address?: string }>();
    const user = body.address && /^0x[0-9a-fA-F]{40}$/.test(body.address) ? getAddress(body.address) : null;
    return streamSSE(c, async (s) => {
      await runAgent({
        messages: body.messages.slice(-16), user,
        gift: async (series, to) => {
          const g = c.req.header('x-goral-attest') === ATTEST;
          if (!g) throw new Error('Confirm you are 18+, not a US person and allowed to buy packs before the agent can gift one');
          return x.giftPack(series, to);
        },
        onEvent: (e) => void s.writeSSE({ event: e.type, data: JSON.stringify(e) }),
      });
    });
  });

  // ---------------------------------------------------------------- fork only: the browser's test wallet talks to the fork
  const RPC_METHODS = new Set(['eth_chainId', 'eth_blockNumber', 'eth_call', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getBlockByNumber', 'eth_getTransactionCount', 'eth_getTransactionReceipt', 'eth_getTransactionByHash', 'eth_sendRawTransaction', 'eth_getBalance', 'eth_getLogs', 'eth_getCode']);
  app.post('/api/rpc', async (c) => {
    if (network() !== 'fork' || !isLocalRpc()) return c.json({ error: 'The RPC proxy is only for a local fork; on mainnet your wallet uses its own RPC' }, 403);
    const body = await c.req.json<{ method: string } | { method: string }[]>();
    const calls = Array.isArray(body) ? body : [body];
    // a method outside the list gets a JSON-RPC "method not found", so clients (viem tries eth_fillTransaction) fall back
    const bad = calls.find((x) => !RPC_METHODS.has(x.method));
    if (bad) return c.json({ jsonrpc: '2.0', id: (bad as { id?: number }).id ?? null, error: { code: -32601, message: `${bad.method} is not served by the fork proxy` } });
    const r = await fetch(rpcUrl(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return c.body(await r.text(), r.status as 200, { 'content-type': 'application/json' });
  });

  // ---------------------------------------------------------------- fork only: a test wallet with ETH and USDC
  app.post('/api/fork/fund', async (c) => {
    if (network() !== 'fork' || !isLocalRpc()) return c.json({ error: 'Only on a local fork' }, 403);
    const { address } = await c.req.json<{ address: string }>();
    const to = getAddress(address);
    const pub = publicClient();
    const holder = (process.env.GORAL_USDC_HOLDER as Address) || '0x4e65fE4DbA92790696d040ac24Aa414708F5c0AB';
    await pub.request({ method: 'anvil_setBalance' as never, params: [to, toHex(parseEther('0.05'))] as never });
    await pub.request({ method: 'anvil_impersonateAccount' as never, params: [holder] as never });
    await pub.request({ method: 'anvil_setBalance' as never, params: [holder, toHex(parseEther('1'))] as never });
    const hash = (await pub.request({ method: 'eth_sendTransaction' as never, params: [{ from: holder, to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, 25_000_000n] }) }] as never })) as `0x${string}`;
    await pub.waitForTransactionReceipt({ hash });
    await pub.request({ method: 'anvil_stopImpersonatingAccount' as never, params: [holder] as never });
    return c.json({ ok: true, eth: '0.05', usdc: '25', usdcTx: hash, note: 'Fork only: ETH set with anvil_setBalance, USDC moved from a real holder by impersonation.' });
  });

  // ---------------------------------------------------------------- the web app and the art
  const web = resolve(ROOT, 'apps/web/dist');
  app.use('/art/*', serveStatic({ root: resolve(ROOT, 'assets'), rewriteRequestPath: (p) => p.replace(/^\/art/, '') }));
  if (existsSync(web)) {
    app.use('/*', serveStatic({ root: web }));
    app.get('*', (c) => c.html(readFileSync(resolve(web, 'index.html'), 'utf8')));
  }
  return app;
}

/** Chat is readable everywhere; only the gift tool is gated (checked inside). */
function geoGateReadsOk() {
  return async (_c: unknown, next: () => Promise<void>) => next();
}

