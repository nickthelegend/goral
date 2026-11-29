/* Fork only: answers Goral's Pyth Entropy requests as the provider the deploy script registered on the real Entropy
 * contract. On mainnet Pyth's own keeper (Fortuna) reveals and this does not run.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, readFileSync } from 'node:fs';
import { parseAbi, parseAbiItem, type Hex } from 'viem';
import { ENTROPY } from '@goral/core';
import { deployment, isLocalRpc, network, publicClient, walletClient } from './chain.ts';
import { loadKey } from './keys.ts';

const requested = parseAbiItem('event Requested(address indexed provider, address indexed caller, uint64 indexed sequenceNumber, bytes32 userContribution, uint32 gasLimit, bytes extraArgs)');
const revealAbi = parseAbi(['function revealWithCallback(address provider, uint64 sequenceNumber, bytes32 userRandomNumber, bytes32 providerRevelation)']);

export function startKeeper(log: (m: string) => void = console.log) {
  const d = deployment();
  if (network() !== 'fork' || !isLocalRpc() || !d?.providerChainFile || !existsSync(d.providerChainFile)) return null;
  const { chain, base } = JSON.parse(readFileSync(d.providerChainFile, 'utf8')) as { chain: Hex[]; base: number };
  const keeper = loadKey('keeper');
  const pub = publicClient();
  const wc = walletClient(keeper);
  let from = BigInt(d.deployBlock);
  const done = new Set<bigint>();
  let busy = false;
  const pass = async () => {
    if (busy) return;
    busy = true;
    try {
      const bal = await pub.getBalance({ address: keeper.address });
      if (bal < 10n ** 16n) await pub.request({ method: 'anvil_setBalance' as never, params: [keeper.address, '0xde0b6b3a7640000'] as never });
      const head = await pub.getBlockNumber();
      if (head < from) return;
      const logs = await pub.getLogs({ address: ENTROPY, event: requested, args: { provider: d.entropyProvider }, fromBlock: from, toBlock: head });
      for (const l of logs) {
        const seq = l.args.sequenceNumber!;
        if (done.has(seq)) continue;
        done.add(seq);
        const rev = chain[chain.length - 1 - (Number(seq) - base)];
        if (!rev) { log(`keeper: Entropy #${seq} is past our hash chain`); continue; }
        try {
          const hash = await wc.writeContract({ address: ENTROPY, abi: revealAbi, functionName: 'revealWithCallback', args: [d.entropyProvider, seq, l.args.userContribution!, rev], chain: wc.chain, account: keeper });
          const r = await pub.waitForTransactionReceipt({ hash });
          log(`keeper: revealed Entropy #${seq} → ${r.status} ${hash}`);
        } catch (e) {
          log(`keeper: reveal #${seq} failed: ${(e as Error).message.split('\n')[0]}`);
        }
      }
      from = head + 1n;
    } catch (e) {
      log(`keeper: ${(e as Error).message.split('\n')[0]}`);
    } finally {
      busy = false;
    }
  };
  const t = setInterval(pass, 1500);
  void pass();
  return { stop: () => clearInterval(t), address: keeper.address };
}
