/* Buying a pack from the server's relay wallet: what x402 payers and the agent's gift get. The relay pays the pack in
 * USDC; Chainlink VRF is paid by Goral's subscription, so the payer needs no ETH. Every call data carries the Base
 * Builder Code.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { encodeFunctionData, erc20Abi, getAddress, parseEventLogs, type Address, type PrivateKeyAccount } from 'viem';
import { USDC, goralAbi, withSuffix } from '@goral/core';
import { publicClient, walletClient } from './chain.ts';
import { dep } from './reads.ts';

export const builderCode = () => process.env.BASE_BUILDER_CODE?.trim() || null;

/** Buys a pack for `to` and asks VRF to draw it; with `sealedUntil` set, buys a sealed gift `to` rips themselves. */
export async function ripFor(from: PrivateKeyAccount, seriesId: number, to: Address, sealedUntil?: number) {
  const d = dep();
  const pub = publicClient();
  const wc = walletClient(from);
  const allowance = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'allowance', args: [from.address, d.goral] });
  if (allowance < 10n ** 9n) {
    const h = await wc.sendTransaction({ to: USDC, data: withSuffix(encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [d.goral, 2n ** 255n] }), builderCode()), chain: wc.chain, account: from });
    await pub.waitForTransactionReceipt({ hash: h });
  }
  const call = sealedUntil === undefined
    ? encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [seriesId, getAddress(to)] })
    : encodeFunctionData({ abi: goralAbi, functionName: 'giftPack', args: [seriesId, getAddress(to), BigInt(sealedUntil)] });
  const data = withSuffix(call, builderCode());
  const hash = await wc.sendTransaction({ to: d.goral, data, chain: wc.chain, account: from });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error(`buyPack reverted: ${hash}`);
  const ev = parseEventLogs({ abi: goralAbi, logs: r.logs, eventName: 'PackBought' })[0];
  const drawn = parseEventLogs({ abi: goralAbi, logs: r.logs, eventName: 'DrawRequested' })[0];
  return { tx: hash, packId: Number(ev?.args.packId ?? 0), requestId: drawn ? drawn.args.requestId.toString() : null, sealed: sealedUntil !== undefined, to: getAddress(to) };
}

/** Waits until the pack is opened (the VRF callback minted the cards). */
export async function waitOpened(packId: number, timeoutMs = 120_000) {
  const d = dep();
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const p = (await publicClient().readContract({ address: d.goral, abi: goralAbi, functionName: 'pack', args: [BigInt(packId)] })) as { state: number; random: string };
    if (p.state === 2) return p;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Pack ${packId} is still waiting for Chainlink VRF after ${timeoutMs / 1000}s`);
}
