/* End to end on a base-anvil fork of Base mainnet, against a running Goral server (GORAL_URL) and its fork (GORAL_RPC).
 * Real USDC, real Coinbase B20 stocks, real Chainlink price feeds, Chainlink's real VRFCoordinatorV2_5 (fulfilled by the
 * server's keeper with real proofs for a fork-registered key), real KyberSwap routes for instant sells, real BaseStonk
 * and Coinbase APIs, real x402 settlement, the real Claude Haiku agent. Writes docs/proof/fork-e2e.json.
 *   GORAL_URL=http://127.0.0.1:8780 GORAL_RPC=http://127.0.0.1:8783 npx tsx scripts/e2e.ts
 * Steps that move time (gift locks, Secret Santa, the 60-day gift expiry) run late, so Chainlink prices stay fresh
 * for everything that needs them.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeFunctionData, erc20Abi, getAddress, parseEventLogs, type Address, type Hex, type PrivateKeyAccount } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ExactEvmScheme as ClientScheme } from '@x402/evm/exact/client';
import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from '@x402/fetch';
import { CHAINLINK_EQUITY_FEEDS, STOCKS, USDC, VRF, circlesAbi, goralAbi, marketAbi, readBuilderCodes, socialAbi, withSuffix } from '@goral/core';
import { createMcp } from '../../mcp/src/server.ts';
import { ROOT, publicClient, walletClient } from '../src/chain.ts';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const ATTEST = 'adult-not-us-allowed';
const CODE = process.env.BASE_BUILDER_CODE || 'bc_goral_fork';
const noAgent = process.env.E2E_NO_AGENT === '1';
const evidence = resolve(ROOT, process.env.GORAL_PROOF_DIR || (noAgent ? 'test-results/no-agent' : 'docs/proof'));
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
const warp = async (s: number) => { await pub.request({ method: 'evm_increaseTime' as never, params: [s] as never }); await pub.request({ method: 'evm_mine' as never, params: [] as never }); };
const now = async () => Number((await pub.getBlock()).timestamp);

const user = privateKeyToAccount(generatePrivateKey());
const friend = privateKeyToAccount(generatePrivateKey());
const carol = privateKeyToAccount(generatePrivateKey());
const agentBuyer = privateKeyToAccount(generatePrivateKey());
let goral: Address;
let circles: Address;
let social: Address;
const cardsOf: Record<string, number[]> = {};

async function send(who: PrivateKeyAccount, to: Address, data: Hex) {
  const w = walletClient(who);
  const h = await w.sendTransaction({ to, data: withSuffix(data, CODE), chain: w.chain, account: who });
  const r = await pub.waitForTransactionReceipt({ hash: h });
  assert(r.status === 'success', `reverted ${h}`);
  return { hash: h, receipt: r };
}
async function reverts(who: Address, to: Address, data: Hex) {
  try { await pub.call({ account: who, to, data }); return false; } catch { return true; }
}
async function approve(who: PrivateKeyAccount, spender: Address) {
  const a = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'allowance', args: [who.address, spender] });
  if (a < 100_000_000n) await send(who, USDC, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [spender, 1_000_000_000n] }));
}
type PackCards = { state: number; requestId?: string; cards: { id: number; rarity: number; stock: string; units: number }[]; openTx?: string };
async function waitPack(packId: number): Promise<PackCards> {
  for (let i = 0; i < 90; i++) {
    const c = (await get(`/api/pack/${packId}/cards`)).body as unknown as PackCards;
    if (c.state === 2 && c.cards.length) return c;
    await new Promise((res) => setTimeout(res, 1000));
  }
  throw new Error(`pack ${packId} never opened (is the VRF keeper running?)`);
}
async function rip(series: number, who = user) {
  await approve(who, goral);
  const b = await send(who, goral, encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [series, who.address] }));
  const packId = Number(parseEventLogs({ abi: goralAbi, logs: b.receipt.logs, eventName: 'PackBought' })[0]!.args.packId);
  const c = await waitPack(packId);
  for (const x of c.cards) (cardsOf[x.stock] ??= []).push(x.id);
  return { packId, buyTx: b.hash, cards: c.cards, openTx: c.openTx!, requestId: c.requestId! };
}
const owner = async (id: number) => getAddress((await pub.readContract({ address: goral, abi: goralAbi, functionName: 'ownerOf', args: [BigInt(id)] })) as Address);
async function sell(who: PrivateKeyAccount, cardId: number) {
  for (let attempt = 1; ; attempt++) {
    const q = (await get(`/api/sell/${cardId}/quote`, { 'x-goral-attest': ATTEST })).body as { router: Address; data: Hex; minUsdcOut: string; quotedUsdc: number; error?: string };
    try {
      assert(!q.error, q.error ?? '');
      const b0 = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [who.address] });
      const r = await send(who, goral, encodeFunctionData({ abi: goralAbi, functionName: 'sellCard', args: [BigInt(cardId), q.router, q.data, BigInt(q.minUsdcOut)] }));
      const b1 = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [who.address] });
      assert(b1 - b0 >= BigInt(q.minUsdcOut), 'got less than the minimum');
      return { tx: r.hash, got: Number(b1 - b0) / 1e6, quoted: q.quotedUsdc, min: Number(q.minUsdcOut) / 1e6 };
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((res) => setTimeout(res, 2000)); // a route quoted at mainnet's head can go stale against the fork
    }
  }
}

async function main() {
  let first!: Awaited<ReturnType<typeof rip>>;

  await step('Server healthy on a Base fork; Goral, Circles and Social deployed; VRF on Chainlink\'s coordinator', async () => {
    const h = (await get('/api/health')).body as { ok: boolean; network: string; goral: string; circles: string; social: string; block: string; vrf: { coordinator: string; keyHash: string; subId: string; fulfiller: string } };
    assert(h.ok && h.network === 'fork' && h.goral && h.circles && h.social, 'not ready');
    assert(getAddress(h.vrf.coordinator) === getAddress(VRF.coordinator), 'wrong coordinator');
    goral = getAddress(h.goral);
    circles = getAddress(h.circles);
    social = getAddress(h.social);
    return { detail: `Goral ${goral}, fork block ${h.block}, VRF ${h.vrf.coordinator} sub ${h.vrf.subId.slice(0, 12)}…, ${h.vrf.fulfiller}` };
  });
  await step('Packs: four Foil series at EV 92.13% and two holders-only perks at 97.05%, all covered by the vault', async () => {
    const p = (await get('/api/packs')).body.packs as { name: string; evBps: number; drop?: unknown; holdersOnly: string | null; reserve: { canBuy: boolean; packsCovered: number }; stock: { priceUsd: number } }[];
    const pub4 = p.filter((x) => !x.holdersOnly && !x.drop);
    const perks = p.filter((x) => x.holdersOnly);
    assert(pub4.length === 4 && pub4.every((x) => x.evBps === 9213 && x.reserve.canBuy && x.stock.priceUsd > 0), JSON.stringify(pub4.map((x) => [x.name, x.evBps, x.reserve])));
    assert(perks.length === 2 && perks.every((x) => x.evBps === 9705), 'holder perks missing');
    return { detail: `${pub4.map((x) => `${x.name} covers ${x.reserve.packsCovered}`).join(', ')}; perks: ${perks.map((x) => `${x.name} (${x.holdersOnly} holders)`).join(', ')}` };
  });
  await step('Chainlink: every equity feed on Base read live, and each pack stock\'s last rounds', async () => {
    const f = (await get('/api/feeds')).body.feeds as { key: string; price: number | null }[];
    assert(f.length === CHAINLINK_EQUITY_FEEDS.length && f.every((x) => x.price && x.price > 0), `feeds: ${JSON.stringify(f.filter((x) => !x.price))}`);
    const h = (await get('/api/price/NVDA')).body as { points?: { p: number }[] };
    assert((h.points?.length ?? 0) >= 2, 'no history');
    return { detail: `${f.length} feeds (${f.slice(0, 5).map((x) => `${x.key} $${x.price!.toFixed(2)}`).join(', ')}, …); NVDA ${h.points!.length} rounds` };
  });
  await step('Fork faucet funds four fresh wallets (ETH set, USDC moved from a real holder)', async () => {
    for (const a of [user, friend, carol, agentBuyer]) assert((await post('/api/fork/fund', { address: a.address })).status === 200, 'fund failed');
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
  await step('Rip NVIDIA: USDC only, a real VRF request, the keeper\'s proof verified by the coordinator, five cards minted', async () => {
    const e0 = await pub.getBalance({ address: user.address });
    first = await rip(0);
    const req = parseEventLogs({ abi: goralAbi, logs: (await pub.getTransactionReceipt({ hash: first.buyTx })).logs, eventName: 'DrawRequested' })[0]!;
    assert(req.args.requestId.toString() === first.requestId, 'request mismatch');
    return { detail: `pack ${first.packId}, request ${first.requestId.slice(0, 12)}…: ${first.cards.map((c) => `#${c.id} r${c.rarity}`).join(', ')}; ETH spent only on gas (${(Number(e0 - (await pub.getBalance({ address: user.address }))) / 1e18).toFixed(6)})`, txs: [first.buyTx, first.openTx] };
  });
  await step('The buy carries the Base Builder Code (ERC-8021), read back from the tx input', async () => {
    const tx = await pub.getTransaction({ hash: first.buyTx as Hex });
    const codes = readBuilderCodes(tx.input);
    assert(codes?.includes(CODE), `no code in ${tx.input.slice(-80)}`);
    return { detail: `codes ${JSON.stringify(codes)} in ${tx.hash}` };
  });
  await step('Flip: each card\'s VRF proof re-checked off chain, then word → roll → rarity; all match', async () => {
    const out = [];
    for (const c of first.cards) {
      const v = (await get(`/api/card/${c.id}/verify`)).body as { match: boolean; roll: number; derived: { name: string }; vrf: { proofOk: boolean; keyOk: boolean } };
      assert(v.match && v.vrf.proofOk && v.vrf.keyOk, `card ${c.id}: ${JSON.stringify(v).slice(0, 200)}`);
      out.push(`#${c.id} roll ${v.roll} → ${v.derived.name}`);
    }
    return { detail: `proof ok; ${out.join('; ')}` };
  });
  await step('Rip Tesla and SpaceX packs (for the Musk-verse set)', async () => {
    const a = await rip(1);
    const b = await rip(2);
    return { detail: `Tesla pack ${a.packId}, SpaceX pack ${b.packId}`, txs: [a.buyTx, b.buyTx] };
  });
  await step('Claim the Musk-verse set: each card gains 10% more stock from the free reserve', async () => {
    const t = cardsOf.TSLA![0]!;
    const s = cardsOf.SPCX![0]!;
    const before = await Promise.all([t, s].map((id) => pub.readContract({ address: goral, abi: goralAbi, functionName: 'card', args: [BigInt(id)] }) as Promise<{ units: bigint }>));
    const { packId } = (await get(`/api/card/${t}`)).body;
    const receiptUrl = `/api/pack/${packId}/cards`;
    const receiptBefore = (await get(receiptUrl)).body;
    const r = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'claimSet', args: [0, [BigInt(t), BigInt(s)]] }));
    const after = await Promise.all([t, s].map((id) => pub.readContract({ address: goral, abi: goralAbi, functionName: 'card', args: [BigInt(id)] }) as Promise<{ units: bigint }>));
    assert(after[0]!.units === before[0]!.units + before[0]!.units / 10n && after[1]!.units === before[1]!.units + before[1]!.units / 10n, 'bonus wrong');
    const receiptAfter = (await get(receiptUrl)).body;
    assert(receiptBefore.totalUsd !== undefined && receiptAfter.totalUsd === receiptBefore.totalUsd &&
      JSON.stringify(receiptAfter.cards) === JSON.stringify(receiptBefore.cards), 'set bonus changed the original pack receipt');
    return { detail: `TSLA #${t} ${before[0]!.units}→${after[0]!.units}, SPCX #${s} ${before[1]!.units}→${after[1]!.units} units`, txs: [r.hash] };
  });
  await step('Redeem: burning a card sends its NVDAc to the holder', async () => {
    const id = first.cards[0]!.id;
    const c = (await pub.readContract({ address: goral, abi: goralAbi, functionName: 'card', args: [BigInt(id)] })) as { units: bigint };
    const tok = STOCKS[0]!.token;
    const b0 = await pub.readContract({ address: tok, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
    const r = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'redeem', args: [BigInt(id)] }));
    const b1 = await pub.readContract({ address: tok, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
    assert(b1 - b0 === c.units, `got ${b1 - b0}, card held ${c.units}`);
    return { detail: `card #${id} burned, user received ${Number(c.units) / 1e8} NVDAc`, txs: [r.hash] };
  });
  await step('Instant sell: a card\'s stock swapped to USDC through KyberSwap in one call, at least the quoted minimum', async () => {
    const id = first.cards[2]!.id;
    const s = await sell(user, id);
    return { detail: `card #${id}: quoted $${s.quoted.toFixed(4)}, minimum $${s.min.toFixed(4)}, received $${s.got.toFixed(4)} USDC`, txs: [s.tx] };
  });
  await step('Trade: a card sent to a friend; the friend redeems it; the old holder cannot', async () => {
    const id = first.cards[1]!.id;
    const t = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'transferFrom', args: [user.address, friend.address, BigInt(id)] }));
    assert(await reverts(user.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'redeem', args: [BigInt(id)] })), 'old holder could redeem');
    const r = await send(friend, goral, encodeFunctionData({ abi: goralAbi, functionName: 'redeem', args: [BigInt(id)] }));
    return { detail: `card #${id} → ${friend.address}, redeemed by the friend`, txs: [t.hash, r.hash] };
  });
  await step('Basenames: a name resolves on Base for gifting (jesse.base.eth)', async () => {
    const r = (await get('/api/resolve/jesse.base.eth')).body as { address?: string; error?: string };
    assert(r.address && getAddress(r.address) === getAddress('0x2211d1D0020DAEA8039E46Cf1367962070d77DA9'), JSON.stringify(r));
    return { detail: `jesse.base.eth → ${r.address}` };
  });
  await step('Reactions on chain: two wallets react to a pull; the feed and leaderboards show it', async () => {
    const a = await send(friend, social, encodeFunctionData({ abi: socialAbi, functionName: 'react', args: [BigInt(first.packId), 0] }));
    const b = await send(carol, social, encodeFunctionData({ abi: socialAbi, functionName: 'react', args: [BigInt(first.packId), 5] }));
    const f = (await get(`/api/feed?viewer=${friend.address}`)).body.pulls as { packId: number; reactions: number[]; mine: number | null }[];
    const row = f.find((x) => x.packId === first.packId)!;
    assert(row.reactions[0] === 1 && row.reactions[5] === 1 && row.mine === 0, JSON.stringify(row));
    const l = (await get('/api/leaderboards')).body as { topPulls: unknown[]; topBinders: unknown[]; mostLoved: { packId: number }[] };
    assert(l.topPulls.length > 0 && l.topBinders.length > 0 && l.mostLoved[0]?.packId === first.packId, 'leaderboards');
    return { detail: `pack ${first.packId}: 🔥 1, 🐐 1; ${l.topPulls.length} top pulls, ${l.topBinders.length} binders ranked`, txs: [a.hash, b.hash] };
  });
  await step('Share: the pull as a 1200x630 meme card, a share page with OG and Farcaster mini-app tags, the manifest', async () => {
    const r = await fetch(`${URL_}/api/share/${first.packId}.png`);
    const buf = Buffer.from(await r.arrayBuffer());
    assert(r.status === 200 && r.headers.get('content-type') === 'image/png' && buf.readUInt32BE(16) === 1200 && buf.readUInt32BE(20) === 630, `png ${r.status}`);
    mkdirSync(evidence, { recursive: true });
    writeFileSync(resolve(evidence, `share-card-pack-${first.packId}.png`), buf);
    const page = await (await fetch(`${URL_}/share/${first.packId}`)).text();
    assert(page.includes('og:image') && page.includes('fc:miniapp') && page.includes('launch_miniapp'), 'share tags');
    assert(page.includes(`/#pull/${first.packId}`) && page.includes('View this pull'), 'share must open the original pack');
    const m = (await get('/.well-known/farcaster.json')).body as { miniapp?: { requiredChains: string[] } };
    assert(m.miniapp?.requiredChains.includes('eip155:8453'), 'manifest');
    return { detail: `PNG ${buf.length} bytes 1200x630; share page with og:image + fc:miniapp; manifest for eip155:8453` };
  });
  await step('Partners: BaseStonk community coins for each stock and the Coinbase tokenized-stock registry, live', async () => {
    const out = [];
    for (const k of ['NVDA', 'TSLA', 'SPCX', 'AAPL']) {
      const c = (await get(`/api/partners/basestonk/${k}`)).body as { total: number; coins: { symbol: string }[] };
      assert(c.total > 0 && c.coins.length > 0, `${k}: ${JSON.stringify(c).slice(0, 120)}`);
      out.push(`${k} ${c.total}`);
    }
    const reg = (await get('/api/registry')).body as { total: number; stocks: { listed: boolean }[] };
    assert(reg.total > 400 && reg.stocks.every((s) => s.listed), 'registry');
    return { detail: `BaseStonk coins: ${out.join(', ')}; Coinbase registry ${reg.total} stocks, all four of Goral's listed` };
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
    const c = await waitPack(body.packId);
    return { detail: `pack ${body.packId} bought by the relay for ${agentBuyer.address}; ${c.cards.length} cards; USDC settled`, txs: [settle.transaction, body.tx] };
  });
  await step('MCP: goral_packs and goral_verify_card over the MCP protocol', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    const server = createMcp({ url: URL_ });
    await server.connect(b);
    const client = new Client({ name: 'e2e', version: '1' });
    await client.connect(a);
    const tools = await client.listTools();
    const packs = await client.callTool({ name: 'goral_packs', arguments: {} });
    const v = await client.callTool({ name: 'goral_verify_card', arguments: { card_id: first.cards[3]!.id } });
    const vt = JSON.parse((v.content as { text: string }[])[0]!.text) as { match: boolean };
    assert(!packs.isError && vt.match && tools.tools.length >= 9, "mcp failed");
    await client.close();
    return { detail: `${tools.tools.length} tools (${tools.tools.map((t) => t.name).join(', ')}); verify match ${vt.match}` };
  });
  await step(noAgent ? 'Agent: missing credentials produce a setup message' : 'Agent: Claude Haiku answers an odds question with visible tool calls', async () => {
    if (noAgent) {
      const health = await get('/api/health');
      assert(health.body.agent === 'Setup required: ANTHROPIC_API_KEY', 'Cost-free run requires disabled model credentials');
    }
    const r = await fetch(`${URL_}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'What are the odds of a Grail in the NVIDIA pack, and what is the expected value?' }], address: user.address }) });
    const t = await r.text();
    const events = t.split(/\r?\n/).filter((line) => line.startsWith('data:'))
      .map((line) => JSON.parse(line.slice(5)) as { type: string; name?: string; message?: string; text?: string });
    const tools = events.filter((e) => e.type === 'tool_call').map((e) => e.name);
    const err = events.find((e) => e.type === 'error')?.message;
    if (noAgent) {
      assert(err?.includes('Setup required') && tools.length === 0, 'expected setup message without tool calls');
      return { detail: 'No model credential supplied. The chat returned Setup required.' };
    }
    assert(!err, err!);
    assert(tools.length > 0, 'no tool calls');
    const text = events.filter((e) => e.type === 'text').map((e) => e.text).join('');
    return { detail: `tools [${tools.join(', ')}]; said: ${text.replace(/\s+/g, ' ').slice(0, 160)}` };
  });
  await step('Paymaster proxy: refuses calls outside Goral/USDC; says Setup required without CDP_API_KEY', async () => {
    const exec = (to: Address) => encodeFunctionData({ abi: [{ type: 'function', name: 'execute', inputs: [{ type: 'address' }, { type: 'uint256' }, { type: 'bytes' }], outputs: [], stateMutability: 'nonpayable' }], functionName: 'execute', args: [to, 0n, '0x'] });
    const bad = await post('/api/paymaster', { id: 1, method: 'pm_getPaymasterStubData', params: [{ callData: exec('0x000000000000000000000000000000000000dEaD') }, '0x0000000071727De22E5E9d8BAf0edAc6f37da032', '0x2105'] });
    const ok = await post('/api/paymaster', { id: 2, method: 'pm_getPaymasterStubData', params: [{ callData: exec(goral) }, '0x0000000071727De22E5E9d8BAf0edAc6f37da032', '0x2105'] });
    assert(bad.status === 400, `outside target got ${bad.status}`);
    const msg = (ok.body.error as { message: string } | undefined)?.message ?? '';
    assert(ok.status === 503 ? /Setup required/.test(msg) : ok.status === 200, `goral target got ${ok.status} ${msg}`);
    return { detail: `outside target 400; Goral target ${ok.status}${ok.status === 503 ? ' (Setup required: CDP_API_KEY)' : ''}` };
  });

  // ---------------------------------------------------------------- holder club (Base's "stockholder clubs" brief)
  await step('Holder club: join by holding an NVIDIA card, use the perk (a holders-only pack), lose both after selling', async () => {
    const perk = ((await get('/api/packs')).body.packs as { id: number; holdersOnly: string | null }[]).find((p) => p.holdersOnly === 'NVDA')!.id;
    await approve(carol, goral);
    // carol holds nothing: no perk, no club
    assert(await reverts(carol.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [perk, carol.address] })), 'perk sold to a non-holder');
    const c1 = await send(user, social, encodeFunctionData({ abi: socialAbi, functionName: 'createClub', args: ['NVDA Holders', 'green candles only', true, 1] }));
    const clubId = Number(parseEventLogs({ abi: socialAbi, logs: c1.receipt.logs, eventName: 'ClubCreated' })[0]!.args.clubId);
    assert(await reverts(carol.address, social, encodeFunctionData({ abi: socialAbi, functionName: 'join', args: [BigInt(clubId)] })), 'non-holder joined');
    // the user gives carol one NVIDIA card: she proves the holding by joining
    const gift = first.cards[3]!.id;
    await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'transferFrom', args: [user.address, carol.address, BigInt(gift)] }));
    await send(carol, social, encodeFunctionData({ abi: socialAbi, functionName: 'join', args: [BigInt(clubId)] }));
    // the perk: a holders-only pack
    const b = await send(carol, goral, encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [perk, carol.address] }));
    const pid = Number(parseEventLogs({ abi: goralAbi, logs: b.receipt.logs, eventName: 'PackBought' })[0]!.args.packId);
    const pc = await waitPack(pid);
    // carol sells every NVIDIA card she holds: eligibility gone; anyone can drop her; the perk closes
    const mine = [gift, ...pc.cards.map((c) => c.id)];
    for (const id of mine) await sell(carol, id);
    const before = (await get(`/api/club/${clubId}`)).body as { members: { address: string; eligible: boolean }[] };
    assert(before.members.find((m) => getAddress(m.address) === carol.address)?.eligible === false, 'still eligible');
    const d = await send(friend, social, encodeFunctionData({ abi: socialAbi, functionName: 'dropNonHolder', args: [BigInt(clubId), carol.address] }));
    const after = (await get(`/api/club/${clubId}`)).body as { members: unknown[]; binder: unknown[] };
    assert(after.members.length === 1 && after.binder.length > 0, 'not dropped');
    assert(await reverts(carol.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [perk, carol.address] })), 'perk still open');
    return { detail: `club ${clubId}: carol joined with card #${gift}, ripped holders' pack ${pid} (${pc.cards.length} cards), sold ${mine.length} cards, dropped by a third wallet; shared binder ${after.binder.length} cards`, txs: [c1.hash, b.hash, d.hash] };
  });

  // ---------------------------------------------------------------- gifts and Secret Santa (these move time)
  await step('Gift a sealed pack, locked two minutes: the friend can\'t rip early, can after, and owns the cards', async () => {
    const unlock = (await now()) + 120;
    const g = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'giftPack', args: [1, friend.address, BigInt(unlock)] }));
    const pid = Number(parseEventLogs({ abi: goralAbi, logs: g.receipt.logs, eventName: 'PackBought' })[0]!.args.packId);
    const inbox = (await get(`/api/gifts/${friend.address}`)).body as { sealedPacks: { packId: number; unlocked: boolean }[] };
    assert(inbox.sealedPacks.some((p) => p.packId === pid), 'not in the inbox');
    assert(await reverts(friend.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'ripGift', args: [BigInt(pid)] })), 'ripped before unlock');
    assert(await reverts(carol.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'ripGift', args: [BigInt(pid)] })), 'someone else ripped it');
    await warp(121);
    const r = await send(friend, goral, encodeFunctionData({ abi: goralAbi, functionName: 'ripGift', args: [BigInt(pid)] }));
    const c = await waitPack(pid);
    assert((await owner(c.cards[0]!.id)) === friend.address, 'cards not the friend\'s');
    return { detail: `pack ${pid} from ${user.address.slice(0, 8)}… to ${friend.address.slice(0, 8)}…: locked → ripped after unlock, ${c.cards.length} cards to the friend`, txs: [g.hash, r.hash] };
  });
  await step('Time-locked card gift: claimed after it unlocks, not before', async () => {
    const id = cardsOf.TSLA![1]!;
    const unlock = (await now()) + 60;
    const g = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'giftCard', args: [BigInt(id), friend.address, BigInt(unlock)] }));
    assert((await owner(id)) === goral, 'not in escrow');
    assert(await reverts(friend.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'claimCard', args: [BigInt(id)] })), 'claimed early');
    await warp(61);
    const r = await send(friend, goral, encodeFunctionData({ abi: goralAbi, functionName: 'claimCard', args: [BigInt(id)] }));
    assert((await owner(id)) === friend.address, 'not claimed');
    return { detail: `TSLA card #${id} held by Goral, then claimed by the friend`, txs: [g.hash, r.hash] };
  });
  await step('Secret Santa: three wallets join, Chainlink VRF deals one cycle, nobody gets their own pack, a receiver rips', async () => {
    const until = (await now()) + 120;
    const c = await send(user, circles, encodeFunctionData({ abi: circlesAbi, functionName: 'createCircle', args: [2, BigInt(until), 'Desk Santa'] }));
    const cid = Number(parseEventLogs({ abi: circlesAbi, logs: c.receipt.logs, eventName: 'CircleCreated' })[0]!.args.circleId);
    for (const w of [user, friend, carol]) {
      await approve(w, circles);
      await send(w, circles, encodeFunctionData({ abi: circlesAbi, functionName: 'joinCircle', args: [BigInt(cid)] }));
    }
    await warp(121);
    const d = await send(carol, circles, encodeFunctionData({ abi: circlesAbi, functionName: 'drawCircle', args: [BigInt(cid)] }));
    let row: { state: number; dealt?: { givers: string[]; receivers: string[]; packIds: number[] } } | undefined;
    for (let i = 0; i < 60 && row?.state !== 2; i++) {
      row = ((await get('/api/circles')).body.circles as { id: number; state: number; dealt?: { givers: string[]; receivers: string[]; packIds: number[] } }[]).find((x) => x.id === cid);
      if (row?.state !== 2) await new Promise((res) => setTimeout(res, 1000));
    }
    assert(row?.state === 2 && row.dealt, 'not dealt');
    const dealt = row!.dealt!;
    dealt.givers.forEach((g, i) => assert(getAddress(g) !== getAddress(dealt.receivers[i]!), 'someone got their own'));
    assert(new Set(dealt.receivers).size === 3, 'not one each');
    const k = dealt.receivers.findIndex((r) => getAddress(r) === user.address);
    const pid = dealt.packIds[k]!;
    const r = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'ripGift', args: [BigInt(pid)] }));
    const pc = await waitPack(pid);
    return { detail: `circle ${cid}: ${dealt.givers.map((g, i) => `${g.slice(0, 6)}→${dealt.receivers[i]!.slice(0, 6)}`).join(', ')}; the user ripped pack ${pid} (${pc.cards.length} cards)`, txs: [c.hash, d.hash, r.hash] };
  });
  await step('A limited drop consumes one edition, the buyer can sell its intact card on the market', async () => {
    type Edition = { id: number; drop: { issued: number; cap: number } | null };
    const editions = async () => (await get('/api/packs')).body.packs as Edition[];
    const edition = (await editions()).find((p) => p.drop)!;
    const draw = await rip(edition.id);
    const after = (await editions()).find((p) => p.id === edition.id)!;
    assert(after.drop!.issued === edition.drop!.issued + 1, 'edition counter');
    const market = getAddress((await get('/api/health')).body.market as Address);
    const id = BigInt(draw.cards[0]!.id);
    const c = () => pub.readContract({ address: goral, abi: goralAbi, functionName: 'card', args: [id] });
    const units = (await c()).units;
    await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'approve', args: [market, id] }));
    const list = await send(user, market, encodeFunctionData({ abi: marketAbi, functionName: 'list', args: [id, 900_000n] }));
    const book = (await get('/api/market')).body;
    const floor = (book.floors as { price: string | null }[])[draw.cards[0]!.rarity]!.price;
    assert(floor !== null && BigInt(floor) <= 900_000n, 'rarity floor missing');
    await approve(friend, market);
    const buy = await send(friend, market, encodeFunctionData({ abi: marketAbi, functionName: 'buy', args: [id, user.address, 900_000n] }));
    assert(await owner(Number(id)) === friend.address && (await c()).units === units, 'buyer or backing mismatch');
    return { detail: `Edition ${after.drop!.issued}/${after.drop!.cap}, card #${id}, ${units} units delivered`, txs: [draw.buyTx, list.hash, buy.hash] };
  });
  await step('Burn five matching cards; Flip verifies the winning input and upgraded rarity', async () => {
    type Held = { id: number; rarity: number };
    let candidates: Held[] = [];
    for (let n = 0; n < 8; n++) {
      const cards = (await get(`/api/binder/${user.address}`)).body.cards as Held[];
      candidates = cards.filter((c) => c.rarity === 0).slice(0, 5);
      if (candidates.length === 5) break;
      await rip(n % 2);
    }
    assert(candidates.length === 5, 'need five Common cards');
    const ids = candidates.map((c) => BigInt(c.id)) as [bigint,bigint,bigint,bigint,bigint];
    const tx = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'tradeUp', args: [ids] }));
    const pid = parseEventLogs({ abi: goralAbi, logs: tx.receipt.logs, eventName: 'TradeStarted' })[0]!.args.packId;
    const result = await waitPack(Number(pid));
    const v = (await get(`/api/card/${result.cards[0]!.id}/verify`)).body as { match: boolean; trade: { selected: number; weight: number }; vrf: { proofOk: boolean } };
    assert(v.match && v.vrf.proofOk && ids.includes(BigInt(v.trade.selected)) && v.trade.weight === 200000 && result.cards[0]!.rarity === 1, 'invalid trade draw');
    return { detail: `Input #${v.trade.selected} → Uncommon #${result.cards[0]!.id}`, txs: [tx.hash, result.openTx!] };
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
  await step('Expired gift: unripped 60 days after unlocking, the giver reclaims every cent and the recipient can\'t rip', async () => {
    const g = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'giftPack', args: [3, carol.address, 0n] }));
    const pid = Number(parseEventLogs({ abi: goralAbi, logs: g.receipt.logs, eventName: 'PackBought' })[0]!.args.packId);
    assert(await reverts(user.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'reclaimGift', args: [BigInt(pid)] })), 'reclaimed early');
    await warp(60 * 86_400 + 1);
    const b0 = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
    const r = await send(user, goral, encodeFunctionData({ abi: goralAbi, functionName: 'reclaimGift', args: [BigInt(pid)] }));
    const b1 = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
    assert(b1 - b0 === 1_000_000n, `refund ${b1 - b0}`);
    assert(await reverts(carol.address, goral, encodeFunctionData({ abi: goralAbi, functionName: 'ripGift', args: [BigInt(pid)] })), 'ripped after reclaim');
    return { detail: `pack ${pid}: $1.00 back to the giver; the recipient's rip now reverts`, txs: [g.hash, r.hash] };
  });

  const ok = rows.filter((r) => r.ok).length;
  console.log(`\n${ok} / ${rows.length} passed`);
  const block = await pub.getBlockNumber();
  mkdirSync(evidence, { recursive: true });
  writeFileSync(resolve(evidence, 'fork-e2e.json'), JSON.stringify({ ranAt: new Date().toISOString(), network: 'base-anvil fork of Base mainnet', forkHead: Number(block), goral, circles, social, user: user.address, passed: ok, total: rows.length, rows }, null, 2));
  process.exit(ok === rows.length ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
