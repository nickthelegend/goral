/* Deploys Goral and seeds it.
 *
 *   Fork (default):  GORAL_RPC=http://127.0.0.1:8783 npx tsx scripts/deploy.ts
 *     - refuses a non-local RPC;
 *     - registers our own Pyth Entropy provider on the real Entropy contract (Pyth's keeper doesn't watch a fork),
 *       with a 4096-long hash chain in data/provider-chain.json (fork only);
 *     - funds the deployer from a USDC holder (impersonated, fork only) and fills the vault by buying each stock on
 *       KyberSwap's real route, executed on the fork; then restocks.
 *
 *   Mainnet:  GORAL_NETWORK=mainnet npx tsx scripts/deploy.ts            (dry run: reads only, prints what to fund)
 *             GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH npx tsx scripts/deploy.ts --yes
 *     - uses Pyth's default Entropy provider and the Starter series; buys GORAL_SEED_USD of each stock via KyberSwap;
 *     - writes deployments/mainnet.json and docs/proof/mainnet.json and fills the README table.
 *             ... --sweep-only --return <address>   sends revenue USDC, free stock and ETH back at the end.
 * Keys: data/deployer.key (0600, never printed). Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { encodeFunctionData, erc20Abi, formatEther, formatUnits, getAddress, keccak256, parseAbi, parseEther, toHex, type Address, type Hex } from 'viem';
import { ENTROPY, ENTROPY_DEFAULT_PROVIDER, SERIES, SETS, STOCKS, USDC, goralAbi, goralBytecode, stockByKey } from '@goral/core';
import { ROOT, dataDir, deploymentPath, isLocalRpc, network, publicClient, rpcUrl, walletClient, type Deployment } from '../src/chain.ts';
import { agentKey, facilitatorKey, loadKey, relayKey } from '../src/keys.ts';
import { kyberBuild, kyberRoute } from '../src/kyber.ts';

const args = process.argv.slice(2);
const net = network();
const pub = publicClient();
const deployer = loadKey('deployer', process.env.GORAL_DEPLOYER_KEY_FILE);
const wallet = walletClient(deployer);
const log = (...a: unknown[]) => console.log(...a);
const USDC_HOLDER: Address = (process.env.GORAL_USDC_HOLDER as Address) || '0x4e65fE4DbA92790696d040ac24Aa414708F5c0AB';
const entropyAbi = parseAbi(['function register(uint128 feeInWei, bytes32 commitment, bytes commitmentMetadata, uint64 chainLength, bytes uri)', 'function getProviderInfoV2(address) view returns ((uint128,uint128,bytes32,uint64,bytes,bytes,uint64,uint64,bytes32,uint64,uint64,address,uint32,uint8))']);

async function send(label: string, to: Address, data: Hex, value = 0n, from = wallet, gas?: bigint) {
  const hash = await from.sendTransaction({ to, data, value, gas, chain: from.chain, account: from.account! });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  log(`  ${label}: ${hash} (gas ${r.gasUsed})`);
  gasLog[label] = r.gasUsed.toString();
  return { hash, receipt: r };
}

const gasLog: Record<string, string> = {};
const rpc = (method: string, params: unknown[]) => pub.request({ method: method as never, params: params as never });

async function main() {
  const chainId = await pub.getChainId();
  if (chainId !== 8453) throw new Error(`Expected Base (8453), got chain ${chainId}`);
  if (net === 'fork' && !isLocalRpc()) throw new Error(`Fork deploy refuses a non-local RPC (${rpcUrl()})`);
  if (net === 'mainnet') return mainnet();
  return fork();
}

async function fork() {
  log(`Goral fork deploy on ${rpcUrl()} (block ${await pub.getBlockNumber()})`);
  if (existsSync(deploymentPath('fork')) && !args.includes('--fresh')) {
    const prev = JSON.parse(readFileSync(deploymentPath('fork'), 'utf8')) as Deployment;
    const code = await pub.getCode({ address: prev.goral }).catch(() => undefined);
    if (code && code !== '0x') return log(`Goral already deployed on this fork at ${prev.goral}; pass --fresh to redeploy`);
  }
  const txs: Record<string, string> = {};
  await rpc('anvil_setBalance', [deployer.address, toHex(parseEther('5'))]);

  // 1. our own Entropy provider with a hash chain
  const provider = loadKey('provider');
  await rpc('anvil_setBalance', [provider.address, toHex(parseEther('1'))]);
  const N = 4096;
  const chain: Hex[] = [keccak256(toHex(`goral fork provider ${Date.now()}`))];
  for (let i = 1; i < N; i++) chain.push(keccak256(chain[i - 1]!));
  const pw = walletClient(provider);
  const reg = await send('Entropy register (own provider)', ENTROPY, encodeFunctionData({ abi: entropyAbi, functionName: 'register', args: [0n, chain[N - 1]!, '0x', BigInt(N), '0x'] }), 0n, pw);
  txs.entropyRegister = reg.hash;
  const info = await pub.readContract({ address: ENTROPY, abi: entropyAbi, functionName: 'getProviderInfoV2', args: [provider.address] });
  const providerBase = Number(info[7]) - 1;
  mkdirSync(dataDir(), { recursive: true });
  const chainFile = resolve(dataDir(), 'provider-chain.json');
  writeFileSync(chainFile, JSON.stringify({ provider: provider.address, base: providerBase, chain }), { mode: 0o600 });

  // 2. the contract
  const deployHash = await wallet.deployContract({ abi: goralAbi, bytecode: goralBytecode, args: [deployer.address, USDC, ENTROPY, provider.address, process.env.GORAL_IMAGE_BASE || 'http://127.0.0.1:8780/art'], chain: wallet.chain, account: deployer });
  const dr = await pub.waitForTransactionReceipt({ hash: deployHash });
  const goral = getAddress(dr.contractAddress!);
  txs.deploy = deployHash;
  log(`  Goral deployed at ${goral} (gas ${dr.gasUsed})`);
  const d = await seed(goral, SERIES.fork, txs);

  // 3. USDC for the vault buys, from a holder (fork only)
  const perStock = BigInt(Math.round(Number(process.env.GORAL_FORK_SEED_USD || '3500') * 1e6));
  await rpc('anvil_impersonateAccount', [USDC_HOLDER]);
  await rpc('anvil_setBalance', [USDC_HOLDER, toHex(parseEther('1'))]);
  const need = perStock * BigInt(SERIES.fork.length) + 200_000_000n;
  const th = (await rpc('eth_sendTransaction', [{ from: USDC_HOLDER, to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [deployer.address, need] }) }])) as Hex;
  await pub.waitForTransactionReceipt({ hash: th });
  await rpc('anvil_stopImpersonatingAccount', [USDC_HOLDER]);
  log(`  funded deployer with ${formatUnits(need, 6)} USDC from ${USDC_HOLDER} (fork only)`);
  await fillVault(goral, SERIES.fork.map((s) => s.stock), perStock, txs);

  // 4. sponsor fund for Entropy fees (x402 and sponsored rips) and the relay's float
  await send('sponsor fund 0.05 ETH', goral, '0x', parseEther('0.05'));
  const relay = relayKey();
  await rpc('anvil_setBalance', [relay.address, toHex(parseEther('0.1'))]);
  await rpc('anvil_setBalance', [facilitatorKey().address, toHex(parseEther('0.1'))]); // settles x402 payments
  await send('agent wallet 10 USDC (x402 gifts)', USDC, encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [agentKey().address, 10_000_000n] }));
  await send('relay float 50 USDC', USDC, encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [relay.address, 50_000_000n] }));

  const out: Deployment = { network: 'fork', chainId: 8453, goral, deployBlock: Number(dr.blockNumber), owner: deployer.address, entropyProvider: provider.address, providerBase, providerChainFile: chainFile, series: d.series, sets: d.sets, deployedAt: new Date().toISOString(), txs };
  mkdirSync(dirname(deploymentPath('fork')), { recursive: true });
  writeFileSync(deploymentPath('fork'), JSON.stringify(out, null, 2));
  log(`wrote ${deploymentPath('fork')}`);
}

async function seed(goral: Address, series: typeof SERIES.fork, txs: Record<string, string>) {
  const ids = new Map<string, number>();
  for (const s of STOCKS) {
    const r = await send(`addStock ${s.key}`, goral, encodeFunctionData({ abi: goralAbi, functionName: 'addStock', args: [s.token, s.feed, s.sector, s.key] }));
    ids.set(s.key, ids.size);
    txs[`addStock_${s.key}`] = r.hash;
  }
  const out: Deployment['series'] = [];
  for (const [i, s] of series.entries()) {
    const r = await send(`createSeries ${s.name}`, goral, encodeFunctionData({ abi: goralAbi, functionName: 'createSeries', args: [ids.get(s.stock)!, s.cards, BigInt(Math.round(s.priceUsd * 1e6)), s.odds.weights as never, s.odds.multBps as never, s.name] }));
    txs[`series_${i}`] = r.hash;
    out.push({ id: i, stock: s.stock, name: s.name });
  }
  const sets: Deployment['sets'] = [];
  for (const [i, st] of SETS.entries()) {
    if (!st.stocks.every((k) => series.some((s) => s.stock === k))) continue;
    const r = await send(`addSet ${st.name}`, goral, encodeFunctionData({ abi: goralAbi, functionName: 'addSet', args: [st.stocks.map((k) => ids.get(k)!), st.bonusBps, st.name] }));
    txs[`set_${i}`] = r.hash;
    sets.push({ id: sets.length, name: st.name, stocks: st.stocks });
  }
  return { series: out, sets };
}

/** Buys each stock with USDC on KyberSwap's best route and restocks the vault with what arrived. */
async function fillVault(goral: Address, keys: string[], perStock: bigint, txs: Record<string, string>) {
  for (const k of [...new Set(keys)]) {
    const s = stockByKey(k);
    const before = await pub.readContract({ address: s.token, abi: erc20Abi, functionName: 'balanceOf', args: [deployer.address] });
    let sw!: Awaited<ReturnType<typeof send>>;
    // a route quoted at mainnet's head can go stale against the fork (or a block later on mainnet): re-quote, retry
    for (let attempt = 1; ; attempt++) {
      try {
        const route = await kyberRoute(USDC, s.token, perStock);
        const built = await kyberBuild(route, deployer.address, 150);
        const allowance = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'allowance', args: [deployer.address, built.routerAddress] });
        if (allowance < perStock) await send(`approve USDC → KyberSwap (${k})`, USDC, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [built.routerAddress, perStock] }));
        sw = await send(`buy ${k} on KyberSwap (${formatUnits(perStock, 6)} USDC, quoted $${Number(route.routeSummary.amountOutUsd).toFixed(2)} out)`, built.routerAddress, built.data, 0n, wallet, 3_000_000n);
        break;
      } catch (e) {
        if (attempt >= 4) throw e;
        log(`  KyberSwap ${k}: ${(e as Error).message.split('\n')[0]}; re-quoting (${attempt}/3)`);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    txs[`buy_${k}`] = sw.hash;
    const got = (await pub.readContract({ address: s.token, abi: erc20Abi, functionName: 'balanceOf', args: [deployer.address] })) - before;
    await send(`approve ${k} → Goral`, s.token, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [goral, got] }));
    const id = STOCKS.findIndex((x) => x.key === k);
    const rs = await send(`restock ${k} with ${formatUnits(got, 8)} ${s.symbol}`, goral, encodeFunctionData({ abi: goralAbi, functionName: 'restock', args: [id, got] }));
    txs[`restock_${k}`] = rs.hash;
  }
}

async function mainnet() {
  const seedUsd = Number(process.env.GORAL_SEED_USD || '30');
  const series = SERIES.mainnet;
  const stocks = [...new Set(series.map((s) => s.stock))];
  const fee = await pub.readContract({ address: ENTROPY, abi: parseAbi(['function getFeeV2(address,uint32) view returns (uint128)']), functionName: 'getFeeV2', args: [ENTROPY_DEFAULT_PROVIDER, 1_000_000] });
  const eth = await pub.getBalance({ address: deployer.address });
  const usdc = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [deployer.address] });
  const gasPrice = await pub.getGasPrice();
  const needEth = gasPrice * 9_000_000n + 200n * fee; // deploy + seed + restock, plus 200 sponsored rips
  const needUsdc = BigInt(Math.round(seedUsd * stocks.length * 1e6));
  log(`Goral mainnet ${args.includes('--yes') ? 'DEPLOY' : 'dry run'} (reads only until --yes)`);
  log(`  deployer: ${deployer.address}`);
  log(`  has ${formatEther(eth)} ETH, ${formatUnits(usdc, 6)} USDC`);
  log(`  needs ≈ ${formatEther(needEth)} ETH (gas at ${formatUnits(gasPrice, 9)} gwei + 200 Entropy fees of ${formatEther(fee)} ETH) and ${formatUnits(needUsdc, 6)} USDC (vault seed: $${seedUsd} of ${stocks.join(', ')})`);
  log(`  Entropy: ${ENTROPY}, Pyth default provider ${ENTROPY_DEFAULT_PROVIDER}`);
  if (args.includes('--sweep-only')) return sweep();
  if (!args.includes('--yes')) return log('Dry run only. Fund the deployer, then rerun with GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH and --yes.');
  if (process.env.GORAL_MAINNET !== 'I_UNDERSTAND_THIS_SPENDS_REAL_ETH') throw new Error('Refusing: set GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH');
  if (eth < needEth || usdc < needUsdc) throw new Error('Refusing: the deployer is short of ETH or USDC (see above)');
  const txs: Record<string, string> = {};
  const deployHash = await wallet.deployContract({ abi: goralAbi, bytecode: goralBytecode, args: [deployer.address, USDC, ENTROPY, ENTROPY_DEFAULT_PROVIDER, process.env.GORAL_IMAGE_BASE || ''], chain: wallet.chain, account: deployer });
  const dr = await pub.waitForTransactionReceipt({ hash: deployHash });
  const goral = getAddress(dr.contractAddress!);
  txs.deploy = deployHash;
  gasLog.deploy = dr.gasUsed.toString();
  log(`  Goral deployed at ${goral} (gas ${dr.gasUsed})`);
  const d = await seed(goral, series, txs);
  await fillVault(goral, stocks, BigInt(Math.round(seedUsd * 1e6)), txs);
  await send('sponsor fund', goral, '0x', 100n * fee);
  const out: Deployment = { network: 'mainnet', chainId: 8453, goral, deployBlock: Number(dr.blockNumber), owner: deployer.address, entropyProvider: ENTROPY_DEFAULT_PROVIDER, series: d.series, sets: d.sets, deployedAt: new Date().toISOString(), txs };
  mkdirSync(dirname(deploymentPath('mainnet')), { recursive: true });
  writeFileSync(deploymentPath('mainnet'), JSON.stringify(out, null, 2));
  mkdirSync(resolve(ROOT, 'docs/proof'), { recursive: true });
  // a rehearsal on a fork (scripts/mainnet-dryrun.sh) writes only its own proof and never touches the README
  if (process.env.GORAL_REHEARSAL === '1') {
    writeFileSync(resolve(ROOT, 'docs/proof/mainnet-dryrun.json'), JSON.stringify({ ...out, rehearsal: `the exact --yes mainnet path on a base-anvil fork of Base mainnet at block ${dr.blockNumber}, with a throwaway deployer`, gasUsed: gasLog }, null, 2));
    return log(`Rehearsal deploy done: ${goral}`);
  }
  writeFileSync(resolve(ROOT, 'docs/proof/mainnet.json'), JSON.stringify({ ...out, basescan: Object.fromEntries(Object.entries(txs).map(([k, h]) => [k, `https://basescan.org/tx/${h}`])), contract: `https://basescan.org/address/${goral}` }, null, 2));
  fillReadme(goral, txs);
  log(`Goral is live on Base mainnet: https://basescan.org/address/${goral}`);
  log(`Verify: cd packages/contracts && forge verify-contract ${goral} src/Goral.sol:Goral --chain base --constructor-args $(cast abi-encode "constructor(address,address,address,address,string)" ${deployer.address} ${USDC} ${ENTROPY} ${ENTROPY_DEFAULT_PROVIDER} "${process.env.GORAL_IMAGE_BASE || ''}")`);
}

function fillReadme(goral: Address, txs: Record<string, string>) {
  const p = resolve(ROOT, 'README.md');
  if (!existsSync(p)) return;
  const s = readFileSync(p, 'utf8');
  const row = `| Goral (Base mainnet) | [${goral}](https://basescan.org/address/${goral}) | deploy [${txs.deploy!.slice(0, 10)}…](https://basescan.org/tx/${txs.deploy}) |`;
  writeFileSync(p, s.replace(/\| Goral \(Base mainnet\) \|.*\|/, row));
}

async function sweep() {
  const ret = args[args.indexOf('--return') + 1] as Address | undefined;
  if (!ret || !/^0x[0-9a-fA-F]{40}$/.test(ret)) throw new Error('--sweep-only needs --return <address>');
  if (process.env.GORAL_MAINNET !== 'I_UNDERSTAND_THIS_SPENDS_REAL_ETH') throw new Error('Refusing: set GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH');
  const d = JSON.parse(readFileSync(deploymentPath('mainnet'), 'utf8')) as Deployment;
  const usdcFree = (await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [d.goral] })) - (await pub.readContract({ address: d.goral, abi: goralAbi, functionName: 'pendingUsdc' }));
  if (usdcFree > 0n) await send('withdraw revenue USDC', d.goral, encodeFunctionData({ abi: goralAbi, functionName: 'withdrawUsdc', args: [getAddress(ret), usdcFree] }));
  for (const [i] of STOCKS.entries()) {
    const free = await pub.readContract({ address: d.goral, abi: goralAbi, functionName: 'freeUnits', args: [i] });
    if (free > 0n) await send(`withdraw free ${STOCKS[i]!.key}`, d.goral, encodeFunctionData({ abi: goralAbi, functionName: 'withdrawFreeStock', args: [i, getAddress(ret), free] }));
  }
  log('Cards keep their stock: only revenue and free reserve left the vault.');
}

main().catch((e) => {
  console.error(`deploy failed: ${(e as Error).message}`);
  process.exit(1);
});
