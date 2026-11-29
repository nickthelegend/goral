/* KyberSwap aggregator on Base: the best route from USDC into a Coinbase stock (Aerodrome, Uniswap and the rest).
 * Used by the treasury to restock the vault, and for instant sells (stock → USDC, built with Goral as the recipient so
 * Goral.sellCard can check what came back). The route API is public (x-client-id identifies the app).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import type { Address, Hex } from 'viem';

const API = 'https://aggregator-api.kyberswap.com/base/api/v1';
const H = { 'x-client-id': 'goral', 'content-type': 'application/json', accept: 'application/json' };

export async function kyberRoute(tokenIn: Address, tokenOut: Address, amountIn: bigint) {
  const r = await fetch(`${API}/routes?tokenIn=${tokenIn}&tokenOut=${tokenOut}&amountIn=${amountIn}`, { headers: H });
  const j = (await r.json()) as { code: number; message: string; data?: { routeSummary: Record<string, unknown> & { amountOut: string; amountOutUsd: string }; routerAddress: Address } };
  if (j.code !== 0 || !j.data) throw new Error(`KyberSwap has no route ${tokenIn} → ${tokenOut}: ${j.message}`);
  return j.data;
}

export async function kyberBuild(route: Awaited<ReturnType<typeof kyberRoute>>, sender: Address, slippageBps = 100, recipient: Address = sender) {
  const r = await fetch(`${API}/route/build`, { method: 'POST', headers: H, body: JSON.stringify({ routeSummary: route.routeSummary, sender, recipient, slippageTolerance: slippageBps }) });
  const j = (await r.json()) as { code: number; message: string; data?: { routerAddress: Address; data: Hex; amountOut: string } };
  if (j.code !== 0 || !j.data) throw new Error(`KyberSwap build failed: ${j.message}`);
  return j.data;
}
