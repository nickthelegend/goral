/* The mainnet rehearsal's steps (run by scripts/mainnet-dryrun.sh on a fork). Fork-only funding of a throwaway
 * deployer, then the real `scripts/deploy.ts --yes` mainnet path, then one rip against Pyth's default provider, a day's
 * time warp and the refund of the stuck pack. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeFunctionData, erc20Abi, keccak256, parseEther, parseEventLogs, toHex, type Address, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ENTROPY_DEFAULT_PROVIDER, USDC, goralAbi } from '@goral/core';
import { ROOT, isLocalRpc, publicClient, walletClient } from '../src/chain.ts';
import { loadKey } from '../src/keys.ts';

if (!isLocalRpc()) throw new Error('The rehearsal only runs on a local fork');
const pub = publicClient();
const rpc = (method: string, params: unknown[]) => pub.request({ method: method as never, params: params as never });
const HOLDER: Address = '0x4e65fE4DbA92790696d040ac24Aa414708F5c0AB';

async function usdcFrom(to: Address, amount: bigint) {
  await rpc('anvil_impersonateAccount', [HOLDER]);
  await rpc('anvil_setBalance', [HOLDER, toHex(parseEther('1'))]);
  const h = (await rpc('eth_sendTransaction', [{ from: HOLDER, to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amount] }) }])) as Hex;
  await pub.waitForTransactionReceipt({ hash: h });
  await rpc('anvil_stopImpersonatingAccount', [HOLDER]);
}

const deployer = loadKey('deployer', process.env.GORAL_DEPLOYER_KEY_FILE);
await rpc('anvil_setBalance', [deployer.address, toHex(parseEther('1'))]);
await usdcFrom(deployer.address, 100_000_000n);
console.log(`throwaway deployer ${deployer.address} funded on the fork (1 ETH, 100 USDC)`);

// the real mainnet command
const out = execFileSync('npx', ['tsx', 'scripts/deploy.ts', '--yes'], { encoding: 'utf8', env: process.env });
console.log(out);
const proofPath = resolve(ROOT, 'docs/proof/mainnet-dryrun.json');
const proof = JSON.parse(readFileSync(proofPath, 'utf8'));
const goral = proof.goral as Address;

// a user rips against Pyth's default provider
const user = privateKeyToAccount(generatePrivateKey());
await rpc('anvil_setBalance', [user.address, toHex(parseEther('0.01'))]);
await usdcFrom(user.address, 5_000_000n);
const w = walletClient(user);
const fee = (await pub.readContract({ address: goral, abi: goralAbi, functionName: 'quote', args: [0] }))[1];
await pub.waitForTransactionReceipt({ hash: await w.writeContract({ address: USDC, abi: erc20Abi, functionName: 'approve', args: [goral, 1_000_000n], chain: w.chain, account: user }) });
const buy = await w.writeContract({ address: goral, abi: goralAbi, functionName: 'buyPack', args: [0, user.address, keccak256(toHex('rehearsal'))], value: fee, chain: w.chain, account: user });
const r = await pub.waitForTransactionReceipt({ hash: buy });
const ev = parseEventLogs({ abi: goralAbi, logs: r.logs, eventName: 'PackBought' })[0]!;
const providerOk = ev.args.provider.toLowerCase() === ENTROPY_DEFAULT_PROVIDER.toLowerCase();
const before = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
await rpc('evm_increaseTime', [86_401]);
await rpc('evm_mine', []);
const refund = await w.writeContract({ address: goral, abi: goralAbi, functionName: 'refundStuck', args: [ev.args.packId], chain: w.chain, account: user });
await pub.waitForTransactionReceipt({ hash: refund });
const after = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [user.address] });
const q = await pub.readContract({ address: goral, abi: goralAbi, functionName: 'quote', args: [0] });
const steps = {
  ripAgainstPythDefaultProvider: { tx: buy, packId: Number(ev.args.packId), entropySeq: Number(ev.args.seq), provider: ev.args.provider, isPythDefault: providerOk, buyGas: r.gasUsed.toString(), entropyFeeWei: fee.toString() },
  note: "Pyth's keeper (Fortuna) does not watch a fork, so the pack waits; on mainnet it reveals within a block or two",
  stuckRefundAfter24h: { tx: refund, usdcBack: Number(after - before) / 1e6 },
  starterSeries: { lockedPerPackUnits: Number(q[4]) / 1e8, freeUnits: Number(q[5]) / 1e8, canBuy: q[6] },
};
writeFileSync(proofPath, JSON.stringify({ ...proof, steps, ok: providerOk && after - before === 1_000_000n }, null, 2));
console.log(JSON.stringify(steps, null, 2));
if (!providerOk || after - before !== 1_000_000n) process.exit(1);
