/* End to end on a base-anvil fork of Base mainnet, against a running Goral server (GORAL_URL) and its fork (GORAL_RPC).
 * Real USDC, real Coinbase B20 stocks, real Chainlink, the real Pyth Entropy contract (our own provider on the fork),
 * real x402 settlement, the real Claude Haiku agent. Writes docs/proof/fork-e2e.json with every tx hash.
 *   GORAL_URL=http://127.0.0.1:8780 GORAL_RPC=http://127.0.0.1:8783 npx tsx scripts/e2e.ts
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeFunctionData, erc20Abi, getAddress, keccak256, parseEventLogs, toHex, type Address, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ExactEvmScheme as ClientScheme } from '@x402/evm/exact/client';
import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from '@x402/fetch';
import { STOCKS, USDC, goralAbi, readBuilderCodes, withSuffix } from '@goral/core';
import { createMcp } from '../../mcp/src/server.ts';
import { ROOT, publicClient, walletClient } from '../src/chain.ts';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const ATTEST = 'adult-not-us-allowed';
const CODE = process.env.BASE_BUILDER_CODE || 'bc_goral_fork';
const pub = publicClient();
const rows: { n: number; step: string; ok: boolean; detail: string; txs?: string[] }[] = [];
let n = 0;
async function step(name: string, fn: () => Promise<{ detail: string; txs?: string[] }>) {
  n++;
  const t0 = Date.now();
  try {
    const r = await fn();
    rows.push({ n, step: name, ok: true, ...r });
    console.log(`✓ ${n}. ${name}: ${r.detail} (${Date.now() - t0} ms)`);
  } catch (e) {
    rows.push({ n, step: name, ok: false, detail: (e as Error).message.split('\n')[0]! });
    console.log(`✗ ${n}. ${name}: ${(e as Error).message.split('\n')[0]}`);
  }
}
const assert = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const j = async (r: Response) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> });
const get = (p: string, h: Record<string, string> = {}) => fetch(`${URL_}${p}`, { headers: h }).then(j);
const post = (p: string, body: unknown, h: Record<string, string> = {}) => fetch(`${URL_}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }).then(j);

const user = privateKeyToAccount(generatePrivateKey());
const friend = privateKeyToAccount(generatePrivateKey());
const agentBuyer = privateKeyToAccount(generatePrivateKey());
const uw = walletClient(user);
let goral: Address;
const cardsOf: Record<string, number[]> = {};

async function rip(series: number, who = user): Promise<{ packId: number; txs: string[]; cards: { id: number; rarity: number; stock: string; units: number }[] }> {
  const w = walletClient(who);
  const txs: string[] = [];
  const allowance = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'allowance', args: [who.address, goral] });
  if (allowance < 1_000_000n) {
    const h = await w.sendTransaction({ to: USDC, data: withSuffix(encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [goral, 1_000_000n * 20n] }), CODE), chain: w.chain, account: who });
    await pub.waitForTransactionReceipt({ hash: h });
    txs.push(h);
  }
  const packs = (await get('/api/packs')).body.packs as { id: number; entropyFeeWei: string }[];
  const fee = BigInt(packs.find((p) => p.id === series)!.entropyFeeWei);
  const data = withSuffix(encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [series, who.address, keccak256(toHex(`${who.address}-${series}-${Date.now()}`))] }), CODE);
  const h = await w.sendTransaction({ to: goral, data, value: fee, chain: w.chain, account: who });
  const r = await pub.waitForTransactionReceipt({ hash: h });
  assert(r.status === 'success', `buyPack reverted ${h}`);
  txs.push(h);
  const packId = Number(parseEventLogs({ abi: goralAbi, logs: r.logs, eventName: 'PackBought' })[0]!.args.packId);
  for (let i = 0; i < 60; i++) {
    const c = (await get(`/api/pack/${packId}/cards`)).body as { state: number; cards: { id: number; rarity: number; stock: string; units: number }[]; openTx?: string };
    if (c.state === 2 && c.cards.length) {
      if (c.openTx) txs.push(c.openTx);
      for (const x of c.cards) (cardsOf[x.stock] ??= []).push(x.id);
      return { packId, txs, cards: c.cards };
    }
    await new Promise((res) => setTimeout(res, 1000));
  }
  throw new Error(`pack ${packId} never opened (is the keeper running?)`);
}

async function main() {
  await step('Server healthy on a Base fork with Goral deployed', async () => {
    const h = (await get('/api/health')).body as { ok: boolean; network: string; goral: string; block: string; entropy: { provider: string } };
    assert(h.ok && h.network === 'fork' && h.goral, 'not ready');
    goral = getAddress(h.goral);
    return { detail: `Goral ${goral}, fork block ${h.block}, Entropy provider ${h.entropy.provider}` };
  });
  await step('Four packs with frozen odds, EV 92.13%, vault covers five Grails each', async () => {
    const p = (await get('/api/packs')).body.packs as { name: string; evBps: number; reserve: { canBuy: boolean; packsCovered: number }; stock: { priceUsd: number } }[];
    assert(p.length === 4 && p.every((x) => x.evBps === 9213 && x.reserve.canBuy && x.stock.priceUsd > 0), JSON.stringify(p.map((x) => [x.name, x.evBps, x.reserve])));
    return { detail: p.map((x) => `${x.name}: covers ${x.reserve.packsCovered}`).join(', ') };
  });
  await step("Price history: each stock's last Chainlink rounds, read from its real feed", async () => {
    const out: string[] = [];
    for (const k of ['NVDA', 'TSLA', 'SPCX', 'AAPL']) {
      const h = (await get(`/api/price/${k}`)).body as { points?: { t: number; p: number }[] };
      const pts = h.points ?? [];
      assert(pts.length >= 2 && pts.every((x, i) => x.p > 0 && (i === 0 || x.t >= pts[i - 1]!.t)), `${k}: ${JSON.stringify(h).slice(0, 200)}`);
      out.push(`${k} ${pts.length} rounds ($${pts[0]!.p.toFixed(2)} to $${pts[pts.length - 1]!.p.toFixed(2)})`);
    }
    return { detail: out.join(', ') };
  });
  await step('Fork faucet funds a fresh wallet (ETH set, USDC moved from a real holder)', async () => {
    for (const a of [user, friend, agentBuyer]) assert((await post('/api/fork/fund', { address: a.address })).status === 200, 'fund failed');
    const b = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
    return { detail: `user ${user.address} has ${Number(b) / 1e6} USDC` };
  });
  await step('Geo gate: US visitor refused (451), no statement refused (451), statement accepted', async () => {
    const us = await post('/api/rip/check', {}, { 'x-goral-country': 'US', 'x-goral-attest': ATTEST });
    const none = await post('/api/rip/check', {}, { 'x-goral-country': 'IN' });
    const ok = await post('/api/rip/check', {}, { 'x-goral-country': 'IN', 'x-goral-attest': ATTEST });
    assert(us.status === 451 && none.status === 451 && ok.status === 200, `${us.status} ${none.status} ${ok.status}`);
    return { detail: `US ${us.status} (${us.body.code}), no statement ${none.status}, allowed ${ok.status}` };
  });
  let first: Awaited<ReturnType<typeof rip>> | null = null;
  await step('Rip the NVIDIA pack from the user wallet; Pyth Entropy reveals; five cards minted', async () => {
    first = await rip(0);
    return { detail: `pack ${first.packId}: ${first.cards.map((c) => `#${c.id} r${c.rarity} ${c.units.toFixed(6)} NVDAc`).join(', ')}`, txs: first.txs };
  });
  await step('The buy carries the Base Builder Code (ERC-8021), read back from the tx input', async () => {
    const tx = await pub.getTransaction({ hash: first!.txs[first!.txs.length - 2] as Hex });
    const codes = readBuilderCodes(tx.input);
    assert(codes?.includes(CODE), `no code in ${tx.input.slice(-80)}`);
    return { detail: `codes ${JSON.stringify(codes)} in ${tx.hash}` };
  });
  await step('Flip any card: every card of the pack re-derived from Entropy events, all match', async () => {
    const out = [];
    for (const c of first!.cards) {
      const v = (await get(`/api/card/${c.id}/verify`)).body as { match: boolean; roll: number; derived: { name: string } };
      assert(v.match, `card ${c.id} mismatch`);
      out.push(`#${c.id} roll ${v.roll} → ${v.derived.name}`);
    }
    return { detail: out.join('; ') };
  });
  await step('Rip Tesla and SpaceX packs (for the Musk-verse set)', async () => {
    const a = await rip(1);
    const b = await rip(2);
    return { detail: `Tesla pack ${a.packId}, SpaceX pack ${b.packId}`, txs: [...a.txs, ...b.txs] };
  });
  await step('Claim the Musk-verse set: each card gains 10% more stock from the free reserve', async () => {
    const t = cardsOf.TSLA![0]!;
    const s = cardsOf.SPCX![0]!;
    const before = await Promise.all([t, s].map((id) => pub.readContract({ address: goral, abi: goralAbi, functionName: 'card', args: [BigInt(id)] }) as Promise<{ units: bigint }>));
    const h = await uw.sendTransaction({ to: goral, data: withSuffix(encodeFunctionData({ abi: goralAbi, functionName: 'claimSet', args: [0, [BigInt(t), BigInt(s)]] }), CODE), chain: uw.chain, account: user });
    const r = await pub.waitForTransactionReceipt({ hash: h });
    assert(r.status === 'success', 'claimSet reverted');
    const after = await Promise.all([t, s].map((id) => pub.readContract({ address: goral, abi: goralAbi, functionName: 'card', args: [BigInt(id)] }) as Promise<{ units: bigint }>));
    assert(after[0]!.units === before[0]!.units + before[0]!.units / 10n && after[1]!.units === before[1]!.units + before[1]!.units / 10n, 'bonus wrong');
    return { detail: `TSLA #${t} ${before[0]!.units}→${after[0]!.units}, SPCX #${s} ${before[1]!.units}→${after[1]!.units} units`, txs: [h] };
  });
  await step('Redeem: burning a card sends its NVDAc to the holder', async () => {
    const id = first!.cards[0]!.id;
    const c = (await pub.readContract({ address: goral, abi: goralAbi, functionName: 'card', args: [BigInt(id)] })) as { units: bigint };
    const tok = STOCKS[0]!.token;
    const b0 = await pub.readContract({ address: tok, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
    const h = await uw.sendTransaction({ to: goral, data: withSuffix(encodeFunctionData({ abi: goralAbi, functionName: 'redeem', args: [BigInt(id)] }), CODE), chain: uw.chain, account: user });
    await pub.waitForTransactionReceipt({ hash: h });
    const b1 = await pub.readContract({ address: tok, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
    assert(b1 - b0 === c.units, `got ${b1 - b0}, card held ${c.units}`);
    return { detail: `card #${id} burned, user received ${Number(c.units) / 1e8} NVDAc`, txs: [h] };
  });
  await step('Trade: a card sent to a friend; the friend redeems it; the old holder cannot', async () => {
    const id = first!.cards[1]!.id;
    const h1 = await uw.writeContract({ address: goral, abi: goralAbi, functionName: 'transferFrom', args: [user.address, friend.address, BigInt(id)], chain: uw.chain, account: user });
    await pub.waitForTransactionReceipt({ hash: h1 });
    let refused = false;
    try { await pub.simulateContract({ address: goral, abi: goralAbi, functionName: 'redeem', args: [BigInt(id)], account: user.address }); } catch { refused = true; }
    assert(refused, 'old holder could redeem');
    const fw = walletClient(friend);
    const h2 = await fw.writeContract({ address: goral, abi: goralAbi, functionName: 'redeem', args: [BigInt(id)], chain: fw.chain, account: friend });
    const r = await pub.waitForTransactionReceipt({ hash: h2 });
    assert(r.status === 'success', 'friend redeem failed');
    return { detail: `card #${id} → ${friend.address}, redeemed by the friend`, txs: [h1, h2] };
  });
  await step('x402: the rip endpoint answers 402 with USDC-on-Base terms', async () => {
    const r = await fetch(`${URL_}/x402/rip/3?to=${agentBuyer.address}`, { headers: { 'x-goral-attest': ATTEST } });
    assert(r.status === 402, `got ${r.status}`);
    return { detail: `402, payment-required header ${r.headers.get('payment-required') ? 'present' : 'missing'}` };
  });
  await step('x402: an agent wallet with only USDC (no ETH) pays and rips an Apple pack', async () => {
    await pub.request({ method: 'anvil_setBalance' as never, params: [agentBuyer.address, '0x0'] as never });
    const pay = wrapFetchWithPaymentFromConfig(fetch, { schemes: [{ network: 'eip155:8453', client: new ClientScheme(agentBuyer) }] } as never);
    const r = await pay(`${URL_}/x402/rip/3?to=${agentBuyer.address}`, { headers: { 'x-goral-attest': ATTEST } });
    const body = (await r.json()) as { packId: number; tx: string };
    assert(r.status === 200, `HTTP ${r.status} ${JSON.stringify(body)}`);
    const settle = decodePaymentResponseHeader(r.headers.get('payment-response')!) as { transaction: string; success: boolean };
    assert(settle.success, 'not settled');
    for (let i = 0; i < 40; i++) {
      const c = (await get(`/api/pack/${body.packId}/cards`)).body as { state: number; cards: unknown[] };
      if (c.state === 2) return { detail: `pack ${body.packId} bought by the relay for ${agentBuyer.address}; ${c.cards.length} cards; USDC settled`, txs: [settle.transaction, body.tx] };
      await new Promise((res) => setTimeout(res, 1000));
    }
    throw new Error('x402 pack never opened');
  });
  await step('MCP: goral_packs and goral_verify_card over the MCP protocol', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const server = createMcp({ url: URL_ });
    await server.connect(b);
    const client = new Client({ name: 'e2e', version: '1' });
    await client.connect(a);
    const tools = await client.listTools();
    const packs = await client.callTool({ name: 'goral_packs', arguments: {} });
    const v = await client.callTool({ name: 'goral_verify_card', arguments: { card_id: first!.cards[2]!.id } });
    const vt = JSON.parse((v.content as { text: string }[])[0]!.text) as { match: boolean };
    assert(!packs.isError && vt.match, 'mcp failed');
    await client.close();
    return { detail: `${tools.tools.length} tools (${tools.tools.map((t) => t.name).join(', ')}); verify match ${vt.match}` };
  });
  await step('Agent: Claude Haiku answers an odds question with visible tool calls', async () => {
    const r = await fetch(`${URL_}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'What are the odds of a Grail in the NVIDIA pack, and what is the expected value?' }], address: user.address }) });
    const t = await r.text();
    const tools = [...t.matchAll(/"type":"tool_call","id":"[^"]+","name":"([a-z_]+)"/g)].map((m) => m[1]);
    const err = t.match(/"type":"error","message":"([^"]+)"/)?.[1];
    assert(!err, err!);
    assert(tools.length > 0, 'no tool calls');
    const text = [...t.matchAll(/"type":"text","text":"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).join('');
    return { detail: `tools [${tools.join(', ')}]; said: ${text.replace(/\s+/g, ' ').slice(0, 160)}` };
  });
  await step('Paymaster proxy: refuses calls outside Goral/USDC; says Setup required without CDP_API_KEY', async () => {
    const bad = await post('/api/paymaster', { id: 1, method: 'pm_getPaymasterStubData', params: [{ callData: encodeFunctionData({ abi: [{ type: 'function', name: 'execute', inputs: [{ type: 'address' }, { type: 'uint256' }, { type: 'bytes' }], outputs: [], stateMutability: 'nonpayable' }], functionName: 'execute', args: ['0x000000000000000000000000000000000000dEaD', 0n, '0x'] }) }, '0x0000000071727De22E5E9d8BAf0edAc6f37da032', '0x2105'] });
    const ok = await post('/api/paymaster', { id: 2, method: 'pm_getPaymasterStubData', params: [{ callData: encodeFunctionData({ abi: [{ type: 'function', name: 'execute', inputs: [{ type: 'address' }, { type: 'uint256' }, { type: 'bytes' }], outputs: [], stateMutability: 'nonpayable' }], functionName: 'execute', args: [goral, 0n, '0x'] }) }, '0x0000000071727De22E5E9d8BAf0edAc6f37da032', '0x2105'] });
    assert(bad.status === 400, `outside target got ${bad.status}`);
    const msg = (ok.body.error as { message: string } | undefined)?.message ?? '';
    assert(ok.status === 503 ? /Setup required/.test(msg) : ok.status === 200, `goral target got ${ok.status} ${msg}`);
    return { detail: `outside target 400; Goral target ${ok.status}${ok.status === 503 ? ' (Setup required: CDP_API_KEY)' : ''}` };
  });
  await step('Solvency: for every stock the vault holds at least what cards and open packs are owed', async () => {
    const out = [];
    for (const [i, s] of STOCKS.entries()) {
      const bal = await pub.readContract({ address: s.token, abi: erc20Abi, functionName: 'balanceOf', args: [goral] });
      const com = (await pub.readContract({ address: goral, abi: goralAbi, functionName: 'committed', args: [i] })) as bigint;
      assert(bal >= com, `${s.key} short`);
      out.push(`${s.key} ${(Number(bal) / 1e8).toFixed(4)} ≥ ${(Number(com) / 1e8).toFixed(4)}`);
    }
    return { detail: out.join('; ') };
  });

  const ok = rows.filter((r) => r.ok).length;
  console.log(`\n${ok} / ${rows.length} passed`);
  const block = await pub.getBlockNumber();
  mkdirSync(resolve(ROOT, 'docs/proof'), { recursive: true });
  writeFileSync(resolve(ROOT, 'docs/proof/fork-e2e.json'), JSON.stringify({ ranAt: new Date().toISOString(), network: 'base-anvil fork of Base mainnet', forkHead: Number(block), goral, user: user.address, passed: ok, total: rows.length, rows }, null, 2));
  process.exit(ok === rows.length ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
