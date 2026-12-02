/* x402 on Base: agents (and people) rip a pack with one HTTP call and no ETH.
 *   GET /x402/rip/:series?to=0x…  → 402 with the terms (the pack price in USDC on eip155:8453, "exact" scheme);
 *   a paid retry is verified by the facilitator, the relay buys the pack for `to`, and the USDC settles on chain.
 * Facilitator: X402_FACILITATOR_URL (hosted, e.g. Coinbase's with CDP keys) or a local one in this process with its
 * own gas key (data/facilitator.key) doing real verification and real EIP-3009 settlement.
 * The chat agent pays the same endpoint from its own wallet to gift a pack (GORAL_AGENT_DAILY_USD, default $3).
 * Adapted from Orak Base. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import type { Hono } from 'hono';
import { createWalletClient, getAddress, http, publicActions, type Address, type PrivateKeyAccount } from 'viem';
import { base } from 'viem/chains';
import { paymentMiddleware, x402ResourceServer } from '@x402/hono';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { x402Facilitator } from '@x402/core/facilitator';
import { ExactEvmScheme as ServerScheme } from '@x402/evm/exact/server';
import { ExactEvmScheme as FacilitatorScheme } from '@x402/evm/exact/facilitator';
import { ExactEvmScheme as ClientScheme } from '@x402/evm/exact/client';
import { toFacilitatorEvmSigner } from '@x402/evm';
import { wrapFetchWithPaymentFromConfig, decodePaymentResponseHeader } from '@x402/fetch';
import { USDC } from '@goral/core';
import { rpcUrl } from './chain.ts';
import { ATTEST } from './geo.ts';
import { ripFor } from './rip.ts';

export const X402_NETWORK = 'eip155:8453' as const;

export interface X402Log { at: string; dir: 'sold' | 'bought'; series: number; to: string; amount: string; payer: string; settleTx?: string; packId?: number; buyTx?: string }

export function mountX402(app: Hono, deps: { relay: PrivateKeyAccount; facilitatorKey: PrivateKeyAccount; agent: PrivateKeyAccount; payTo: Address; priceUsd: number; selfUrl: () => string }) {
  const log: X402Log[] = [];
  const price = `$${deps.priceUsd.toFixed(2)}`;
  const hosted = process.env.X402_FACILITATOR_URL;
  let local: x402Facilitator | null = null;
  const facilitatorClient = hosted
    ? new HTTPFacilitatorClient({ url: hosted })
    : (() => {
        const wc = createWalletClient({ account: deps.facilitatorKey, chain: base, transport: http(rpcUrl()) }).extend(publicActions);
        local = new x402Facilitator().register(X402_NETWORK, new FacilitatorScheme(toFacilitatorEvmSigner(wc as unknown as Parameters<typeof toFacilitatorEvmSigner>[0])));
        const f = local;
        return { verify: (p: never, r: never) => f.verify(p, r), settle: (p: never, r: never) => f.settle(p, r), getSupported: async () => f.getSupported() };
      })();
  const server = new x402ResourceServer(facilitatorClient as never).register(X402_NETWORK, new ServerScheme());
  let pending: X402Log | null = null;
  server.onAfterSettle(async (ctx) => {
    if (!ctx.result.success || !pending) return;
    pending.settleTx = ctx.result.transaction;
    pending.payer = String(ctx.result.payer ?? pending.payer);
    pending = null;
  });

  if (local) {
    const f = local as x402Facilitator;
    app.get('/x402/facilitator/supported', (c) => c.json(f.getSupported()));
  }

  app.get('/api/x402', (c) =>
    c.json({
      network: X402_NETWORK, asset: USDC, price, payTo: deps.payTo, endpoint: `${deps.selfUrl()}/x402/rip/{series}?to={address}`,
      facilitator: hosted ? { kind: 'hosted', url: hosted } : { kind: 'local', address: deps.facilitatorKey.address },
      relay: deps.relay.address, agent: deps.agent.address, log: log.slice(-20).reverse(),
    }),
  );

  app.use(paymentMiddleware({
    'GET /x402/rip/*': {
      accepts: [{ scheme: 'exact', price, network: X402_NETWORK, payTo: deps.payTo }],
      description: 'Rip one Goral pack on Base: the cards (ERC-721, each backed by Coinbase tokenized stock) go to ?to=',
      mimeType: 'application/json',
    },
  }, server));
  app.get('/x402/rip/:series', async (c) => {
    const series = Number(c.req.param('series'));
    const to = c.req.query('to');
    if (!to || !/^0x[0-9a-fA-F]{40}$/.test(to)) return c.json({ error: 'Pass ?to=<address> for the cards' }, 400);
    const r = await ripFor(deps.relay, series, getAddress(to));
    const entry: X402Log = { at: new Date().toISOString(), dir: 'sold', series, to: r.to, amount: price, payer: '', packId: r.packId, buyTx: r.tx };
    log.push(entry);
    pending = entry;
    return c.json({ ok: true, ...r, note: 'Chainlink VRF answers after three confirmations; the cards then appear in the binder.' });
  });

  const dailyCap = Math.round(Number(process.env.GORAL_AGENT_DAILY_USD || '3') * 1e6);
  const spent = () => log.filter((l) => l.dir === 'bought' && l.at.slice(0, 10) === new Date().toISOString().slice(0, 10)).length * Math.round(deps.priceUsd * 1e6);
  const pay = wrapFetchWithPaymentFromConfig(fetch, {
    schemes: [{ network: X402_NETWORK, client: new ClientScheme(deps.agent) }],
    paymentRequirementsSelector: (_v: number, reqs: { network: string; asset: string; amount: string }[]) => {
      const r = reqs.find((x) => x.network === X402_NETWORK && getAddress(x.asset) === getAddress(USDC));
      if (!r) throw new Error('The seller does not take USDC on Base');
      if (spent() + Number(r.amount) > dailyCap) throw new Error(`The agent's gift budget is used up today ($${(spent() / 1e6).toFixed(2)} of $${(dailyCap / 1e6).toFixed(2)})`);
      return r;
    },
  } as never);
  /** The agent gifts a pack: it pays the x402 endpoint from its own wallet. */
  const giftPack = async (series: number, to: Address) => {
    const r = await pay(`${deps.selfUrl()}/x402/rip/${series}?to=${to}`, { headers: { 'x-goral-attest': ATTEST } });
    const body = await r.json().catch(() => ({}));
    if (r.status !== 200) throw new Error(`x402 rip answered HTTP ${r.status}: ${JSON.stringify(body).slice(0, 200)}`);
    const h = r.headers.get('payment-response');
    const settle = h ? (decodePaymentResponseHeader(h) as { success: boolean; transaction: string }) : null;
    log.push({ at: new Date().toISOString(), dir: 'bought', series, to, amount: price, payer: deps.agent.address, settleTx: settle?.transaction, packId: (body as { packId?: number }).packId });
    return { ...(body as object), paid: { usd: deps.priceUsd, from: deps.agent.address, settleTx: settle?.transaction } };
  };
  return { giftPack, log };
}
