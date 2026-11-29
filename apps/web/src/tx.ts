/* Goral web: every write the app makes, as wallet calls carrying the Base Builder Code (ERC-8021). The wallet signs;
 * the server never holds a user's key. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { encodeFunctionData, erc20Abi, getAddress, parseEventLogs, type Address, type Hex, type TransactionReceipt } from 'viem';
import { circlesAbi, goralAbi, socialAbi, withSuffix } from '@goral/core';
import { api, type Health } from './api.ts';
import { forkClient, mainnetClient, type Call, type Wallet } from './wallet.ts';

let code: string | null | undefined;
async function builderCode() {
  if (code === undefined) code = (await api.ripCheck().catch(() => null))?.builderCode ?? null;
  return code;
}
const call = async (to: string, data: Hex): Promise<Call> => ({ to: getAddress(to), data: withSuffix(data, await builderCode()) });
const client = (h: Health) => (h.network === 'fork' ? forkClient() : mainnetClient());

/** An exact-amount USDC approval when the allowance is short (never unlimited). */
async function approveIfShort(h: Health, w: Wallet, spender: string, amount: bigint, usdc: string): Promise<Call[]> {
  const a = await client(h).readContract({ address: getAddress(usdc), abi: erc20Abi, functionName: 'allowance', args: [w.address, getAddress(spender)] });
  return a >= amount ? [] : [await call(usdc, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [getAddress(spender), amount] }))];
}

export const packIdOf = (rs: TransactionReceipt[]) => {
  for (const r of rs) {
    const ev = parseEventLogs({ abi: goralAbi, logs: r.logs, eventName: 'PackBought' })[0];
    if (ev) return Number(ev.args.packId);
  }
  return null;
};

export async function buyPackCalls(h: Health, w: Wallet, series: number, priceUsd: number, to?: string) {
  const usdc = (await api.ripCheck()).usdc; // also the US / statement gate (451 when blocked)
  const amt = BigInt(Math.round(priceUsd * 1e6));
  return [...(await approveIfShort(h, w, h.goral!, amt, usdc)), await call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [series, getAddress(to ?? w.address)] }))];
}

export async function giftPackCalls(h: Health, w: Wallet, series: number, priceUsd: number, to: string, unlockAt: number) {
  const usdc = (await api.ripCheck()).usdc;
  const amt = BigInt(Math.round(priceUsd * 1e6));
  return [...(await approveIfShort(h, w, h.goral!, amt, usdc)), await call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'giftPack', args: [series, getAddress(to), BigInt(unlockAt)] }))];
}

export const ripGiftCall = (h: Health, packId: number) => call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'ripGift', args: [BigInt(packId)] }));
export const reclaimGiftCall = (h: Health, packId: number) => call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'reclaimGift', args: [BigInt(packId)] }));
export const redeemCall = (h: Health, id: number) => call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'redeem', args: [BigInt(id)] }));
export const giftCardCall = (h: Health, id: number, to: string, unlockAt: number) => call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'giftCard', args: [BigInt(id), getAddress(to), BigInt(unlockAt)] }));
export const claimCardCall = (h: Health, id: number) => call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'claimCard', args: [BigInt(id)] }));
export const cancelCardGiftCall = (h: Health, id: number) => call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'cancelCardGift', args: [BigInt(id)] }));
export const claimSetCall = (h: Health, setId: number, ids: number[]) => call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'claimSet', args: [setId, ids.map(BigInt)] }));
export const sellCall = (h: Health, id: number, router: string, data: string, minOut: string) =>
  call(h.goral!, encodeFunctionData({ abi: goralAbi, functionName: 'sellCard', args: [BigInt(id), getAddress(router), data as Hex, BigInt(minOut)] }));

export const reactCall = (h: Health, packId: number, emoji: number) => call(h.social!, encodeFunctionData({ abi: socialAbi, functionName: 'react', args: [BigInt(packId), emoji] }));
export const createClubCall = (h: Health, name: string, motto: string, open: boolean, gate: number) => call(h.social!, encodeFunctionData({ abi: socialAbi, functionName: 'createClub', args: [name, motto, open, gate] }));
export const joinClubCall = (h: Health, id: number) => call(h.social!, encodeFunctionData({ abi: socialAbi, functionName: 'join', args: [BigInt(id)] }));
export const leaveClubCall = (h: Health, id: number) => call(h.social!, encodeFunctionData({ abi: socialAbi, functionName: 'leave', args: [BigInt(id)] }));
export const dropNonHolderCall = (h: Health, id: number, who: string) => call(h.social!, encodeFunctionData({ abi: socialAbi, functionName: 'dropNonHolder', args: [BigInt(id), getAddress(who) as Address] }));

export const createCircleCall = (h: Health, series: number, joinUntil: number, name: string) => call(h.circles!, encodeFunctionData({ abi: circlesAbi, functionName: 'createCircle', args: [series, BigInt(joinUntil), name] }));
export async function joinCircleCalls(h: Health, w: Wallet, id: number, priceUsd: number) {
  const usdc = (await api.ripCheck()).usdc;
  return [...(await approveIfShort(h, w, h.circles!, BigInt(Math.round(priceUsd * 1e6)), usdc)), await call(h.circles!, encodeFunctionData({ abi: circlesAbi, functionName: 'joinCircle', args: [BigInt(id)] }))];
}
export const drawCircleCall = (h: Health, id: number) => call(h.circles!, encodeFunctionData({ abi: circlesAbi, functionName: 'drawCircle', args: [BigInt(id)] }));

/** Polls the pack until VRF has answered and the cards are minted. */
export async function waitCards(packId: number, onWaiting?: (requestId: string | null) => void) {
  for (let i = 0; i < 150; i++) {
    const r = await api.packCards(packId);
    if (r.state === 2 && r.cards.length) return r;
    if (i === 0) onWaiting?.(r.requestId);
    await new Promise((res) => setTimeout(res, 1200));
  }
  throw new Error('Chainlink VRF has not answered yet. The cards appear in your binder when it does; after 24 h the pack can be refunded.');
}
