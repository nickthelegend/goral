/* Goral web: wallets.
 *  - Fork: a test wallet whose key lives only in this browser (localStorage), talking to the local fork through the
 *    server's /api/rpc proxy. "Get test USDC" funds it from a real USDC holder on the fork.
 *  - Mainnet: Base Account (Coinbase Smart Wallet) via @base-org/account, sending wallet_sendCalls batches; with the
 *    server's CDP paymaster set, gas is sponsored (ERC-7677). Every call carries the Base Builder Code (ERC-8021).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { createPublicClient, createWalletClient, http, parseEventLogs, type Address, type Hex, type TransactionReceipt } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import { goralAbi } from '@goral/core';

export interface Call { to: Address; data: Hex; value?: bigint }
export interface Wallet { kind: 'fork' | 'base-account'; address: Address; send: (calls: Call[], onStep?: (i: number) => void) => Promise<TransactionReceipt[]> }

export const forkClient = () => createPublicClient({ chain: base, transport: http(`${location.origin}/api/rpc`) });
export const mainnetClient = () => createPublicClient({ chain: base, transport: http('https://mainnet.base.org') });

const KEY = 'goral.forkWallet';
function forkKey(): Hex {
  try {
    const k = localStorage.getItem(KEY);
    if (k && /^0x[0-9a-f]{64}$/i.test(k)) return k as Hex;
    const n = generatePrivateKey();
    localStorage.setItem(KEY, n);
    return n;
  } catch {
    return generatePrivateKey();
  }
}

export function forkWallet(): Wallet {
  const account = privateKeyToAccount(forkKey());
  const wc = createWalletClient({ account, chain: base, transport: http(`${location.origin}/api/rpc`) });
  const pub = forkClient();
  return {
    kind: 'fork', address: account.address,
    async send(calls, onStep) {
      const out: TransactionReceipt[] = [];
      for (const [i, c] of calls.entries()) {
        onStep?.(i);
        const hash = await wc.sendTransaction({ to: c.to, data: c.data, value: c.value ?? 0n, chain: base, account });
        const r = await pub.waitForTransactionReceipt({ hash, pollingInterval: 500 });
        if (r.status !== 'success') throw new Error(`Transaction reverted: ${hash}`);
        out.push(r);
      }
      return out;
    },
  };
}

export async function baseAccountWallet(paymaster: boolean): Promise<Wallet> {
  const { createBaseAccountSDK } = await import('@base-org/account');
  const provider = createBaseAccountSDK({ appName: 'Goral', appChainIds: [8453] }).getProvider();
  const [address] = (await provider.request({ method: 'eth_requestAccounts' })) as Address[];
  if (!address) throw new Error('No account from Base Account');
  const pub = mainnetClient();
  return {
    kind: 'base-account', address,
    async send(calls, onStep) {
      onStep?.(0);
      const id = (await provider.request({
        method: 'wallet_sendCalls',
        params: [{ version: '2.0.0', chainId: '0x2105', from: address, atomicRequired: true, calls: calls.map((c) => ({ to: c.to, data: c.data, value: `0x${(c.value ?? 0n).toString(16)}` })), capabilities: paymaster ? { paymasterService: { url: `${location.origin}/api/paymaster` } } : {} }],
      })) as string | { id: string };
      const callsId = typeof id === 'string' ? id : id.id;
      for (let i = 0; i < 120; i++) {
        const st = (await provider.request({ method: 'wallet_getCallsStatus', params: [callsId] })) as { status: number | string; receipts?: { transactionHash: Hex }[] };
        if ((st.status === 200 || st.status === 'CONFIRMED') && st.receipts?.length) return Promise.all(st.receipts.map((r) => pub.getTransactionReceipt({ hash: r.transactionHash })));
        if (typeof st.status === 'number' && st.status >= 400) throw new Error(`The wallet reports the batch failed (${st.status})`);
        await new Promise((r) => setTimeout(r, 1500));
      }
      throw new Error('Timed out waiting for the wallet batch');
    },
  };
}

export function packIdFrom(receipts: TransactionReceipt[]): number | null {
  for (const r of receipts) {
    const ev = parseEventLogs({ abi: goralAbi, logs: r.logs, eventName: 'PackBought' })[0];
    if (ev) return Number(ev.args.packId);
  }
  return null;
}
