/* Fork only: fulfills Goral's Chainlink VRF requests with real proofs.
 * Chainlink's VRF nodes don't watch a local fork, so the deploy script registered a fork-only proving key on Chainlink's
 * real VRFCoordinatorV2_5. This keeper watches the coordinator's RandomWordsRequested events for that key, waits the
 * requested confirmations (mining empty blocks on the fork), builds the VRF proof (packages/core/src/vrf.ts) and calls
 * fulfillRandomWords. The coordinator verifies the proof on chain, charges the subscription and calls Goral back,
 * exactly as it does for Chainlink's nodes on mainnet, where this keeper does not run.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeFunctionData, toHex, type Hex } from 'viem';
import { actualSeed, prove, vrfCoordinatorAbi } from '@goral/core';
import { dataDir, deployment, isLocalRpc, network, publicClient, walletClient } from './chain.ts';
import { loadKey } from './keys.ts';

export function startKeeper(log: (m: string) => void = console.log) {
  const d = deployment();
  const keyFile = resolve(dataDir(), 'fork', 'vrf.key');
  if (network() !== 'fork' || !isLocalRpc() || !d?.vrf?.forkKey || !existsSync(keyFile)) return null;
  const sk = BigInt(readFileSync(keyFile, 'utf8').trim());
  const keeper = loadKey('keeper');
  const pub = publicClient();
  const wc = walletClient(keeper);
  const coordinator = d.vrf.coordinator;
  let from = BigInt(d.deployBlock);
  const done = new Set<string>();
  let busy = false;
  let nonce = BigInt(Date.now());
  const pass = async () => {
    if (busy) return;
    busy = true;
    try {
      const bal = await pub.getBalance({ address: keeper.address });
      if (bal < 10n ** 16n) await pub.request({ method: 'anvil_setBalance' as never, params: [keeper.address, '0xde0b6b3a7640000'] as never });
      const head = await pub.getBlockNumber();
      if (head < from) return;
      const logs = await pub.getContractEvents({ address: coordinator, abi: vrfCoordinatorAbi, eventName: 'RandomWordsRequested', args: { keyHash: d.vrf.keyHash }, fromBlock: from, toBlock: head });
      let next = head + 1n;
      for (const l of logs) {
        const a = l.args;
        const id = a.requestId!.toString();
        if (done.has(id)) continue;
        const blockNum = l.blockNumber!;
        const need = blockNum + BigInt(a.minimumRequestConfirmations!);
        if (head < need) {
          await pub.request({ method: 'anvil_mine' as never, params: [toHex(need - head)] as never });
          if (blockNum < next) next = blockNum; // look again next pass
          continue;
        }
        done.add(id);
        try {
          const block = await pub.getBlock({ blockNumber: blockNum });
          const proof = { ...prove(sk, actualSeed(a.preSeed!, block.hash as Hex), ++nonce), seed: a.preSeed! };
          const rc = { blockNum, subId: a.subId!, callbackGasLimit: a.callbackGasLimit!, numWords: a.numWords!, sender: a.sender!, extraArgs: a.extraArgs! };
          const hash = await wc.sendTransaction({ to: coordinator, data: encodeFunctionData({ abi: vrfCoordinatorAbi, functionName: 'fulfillRandomWords', args: [proof, rc, false] }), gas: 3_000_000n, chain: wc.chain, account: keeper });
          const r = await pub.waitForTransactionReceipt({ hash });
          log(`keeper: VRF request ${id.slice(0, 10)}… fulfilled → ${r.status} ${hash}`);
        } catch (e) {
          done.delete(id);
          log(`keeper: VRF request ${id.slice(0, 10)}… failed: ${(e as Error).message.split('\n')[0]}`);
        }
      }
      from = next;
    } catch (e) {
      log(`keeper: ${(e as Error).message.split('\n')[0]}`);
    } finally {
      busy = false;
    }
  };
  const t = setInterval(pass, 1200);
  void pass();
  return { stop: () => clearInterval(t), address: keeper.address };
}
