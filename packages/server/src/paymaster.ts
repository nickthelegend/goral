/* Gas sponsorship for Base Account users (ERC-7677 paymaster web service on Coinbase Developer Platform).
 * The web app sends wallet_sendCalls with capabilities.paymasterService.url = <server>/api/paymaster. This proxy only
 * sponsors calls to USDC (approve), Goral (buys, gifts, sells, redeems, sets), GoralCircles and GoralSocial, then forwards to
 * CDP with CDP_API_KEY. Without the key it answers "Setup required" and the wallet pays its own gas.
 * Adapted from Orak Base. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import type { Hono } from 'hono';
import { decodeFunctionData, getAddress, parseAbi, type Address, type Hex } from 'viem';
import { USDC } from '@goral/core';
import { deployment } from './chain.ts';

const METHODS = new Set(['pm_getPaymasterStubData', 'pm_getPaymasterData']);
const walletAbi = parseAbi(['function execute(address target, uint256 value, bytes data)', 'function executeBatch((address target, uint256 value, bytes data)[] calls)']);
export const paymasterReady = () => Boolean(process.env.CDP_API_KEY);

export function callTargets(callData: Hex): Address[] {
  const d = decodeFunctionData({ abi: walletAbi, data: callData });
  if (d.functionName === 'execute') return [getAddress(d.args[0])];
  return d.args[0].map((c) => getAddress(c.target));
}

export function mountPaymaster(app: Hono) {
  app.post('/api/paymaster', async (c) => {
    const req = await c.req.json<{ id?: number | string; method: string; params: unknown[] }>().catch(() => null);
    const fail = (status: number, code: number, message: string) => c.json({ jsonrpc: '2.0', id: req?.id ?? null, error: { code, message } }, status as 400);
    if (!req || !METHODS.has(req.method)) return fail(400, -32601, `Only ${[...METHODS].join(' and ')} are served here`);
    const [op, , chainId] = req.params as [{ callData?: Hex }, Address, Hex];
    if (typeof chainId !== 'string' || BigInt(chainId) !== 8453n) return fail(400, -32602, 'Sponsorship is for Base (chain 8453) only');
    let targets: Address[];
    try {
      targets = callTargets(op?.callData ?? '0x');
    } catch {
      return fail(400, -32602, 'The user operation is not a Base Account execute / executeBatch call');
    }
    const d = deployment();
    const allowed = [getAddress(USDC), ...(d ? [d.goral, d.circles, d.social, ...(d.badges ? [d.badges] : []), ...(d.market ? [d.market] : [])].filter(Boolean).map((a) => getAddress(a)) : [])];
    const outside = targets.filter((t) => !allowed.includes(t));
    if (!targets.length || outside.length) return fail(400, -32602, `Goral sponsors gas only for its own calls; not for ${outside.join(', ') || 'an empty call'}`);
    if (!paymasterReady()) return fail(503, -32000, 'Setup required: CDP_API_KEY is not set, so gas is not sponsored. The wallet pays its own gas.');
    const r = await fetch(`https://api.developer.coinbase.com/rpc/v1/base/${process.env.CDP_API_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: req.id ?? 1, method: req.method, params: req.params }) });
    return c.body(await r.text(), r.status as 200, { 'content-type': 'application/json' });
  });
}
