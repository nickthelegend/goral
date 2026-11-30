/* Deploys Goral and seeds it.
 *
 *   Fork (default):  GORAL_RPC=http://127.0.0.1:8783 npx tsx scripts/deploy.ts
 *     - refuses a non-local RPC;
 *     - Chainlink's VRF nodes don't watch a fork, so it registers its own proving key on Chainlink's real
 *       VRFCoordinatorV2_5 (impersonating the coordinator's owner Safe, fork only; key in data/fork/vrf.key, 0600) and
 *       the server's keeper fulfills with real proofs the coordinator verifies;
 *     - funds the deployer from a USDC holder (impersonated, fork only) and fills the vault by buying each stock on
 *       KyberSwap's real route, executed on the fork; then restocks.
 *
 *   Mainnet:  GORAL_NETWORK=mainnet npx tsx scripts/deploy.ts            (dry run: reads only, prints what to fund)
 *             GORAL_NETWORK=mainnet GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH npx tsx scripts/deploy.ts --yes
 *     - creates a Chainlink VRF v2.5 subscription funded with GORAL_VRF_FUND_ETH of native ETH on the 2 gwei lane, the
 *       Starter series; buys GORAL_SEED_USD of each stock via KyberSwap;
 *     - writes deployments/mainnet.json and docs/proof/mainnet.json and fills the README table.
 *             ... --sweep-only --return <address>   sends revenue USDC, free stock and ETH back at the end.
 * Keys: data/deployer.key (0600, never printed). Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { encodeFunctionData, erc20Abi, formatEther, formatUnits, getAddress, parseEther, toHex, type Address, type Hex } from 'viem';
import { KYBER_ROUTER, SERIES, SETS, STOCKS, USDC, VRF, badgesAbi, badgesBytecode, marketAbi, marketBytecode, circlesAbi, circlesBytecode, goralAbi, goralBytecode, keyHashOf, publicKeyOf, rendererAbi, rendererBytecode, socialAbi, socialBytecode, stockByKey, vrfCoordinatorAbi, HOLDER_SERIES } from '@goral/core';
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

  // 1. our own proving key on Chainlink's real coordinator (fork only) and a native-funded subscription
  loadKey('vrf'); // creates data/fork/vrf.key (0600) once; never printed
  const pk = publicKeyOf(BigInt(readFileSync(resolve(dataDir(), 'fork', 'vrf.key'), 'utf8').trim()));
  const keyHash = keyHashOf(pk);
  const safe = await pub.readContract({ address: VRF.coordinator, abi: vrfCoordinatorAbi, functionName: 'owner' });
  const [exists] = await pub.readContract({ address: VRF.coordinator, abi: vrfCoordinatorAbi, functionName: 's_provingKeys', args: [keyHash] });
  if (!exists) {
    await rpc('anvil_impersonateAccount', [safe]);
    await rpc('anvil_setBalance', [safe, toHex(parseEther('1'))]);
    const h = (await rpc('eth_sendTransaction', [{ from: safe, to: VRF.coordinator, data: encodeFunctionData({ abi: vrfCoordinatorAbi, functionName: 'registerProvingKey', args: [pk, 1_000_000_000_000n] }) }])) as Hex;
    await pub.waitForTransactionReceipt({ hash: h });
    await rpc('anvil_stopImpersonatingAccount', [safe]);
    txs.vrfRegisterKey = h;
    log(`  registered a fork-only VRF proving key ${keyHash} on ${VRF.coordinator} (as its owner ${safe}, fork only)`);
  }
  const { subId, txs: subTxs } = await createSubscription(parseEther('2'));
  Object.assign(txs, subTxs);

  // 2. the contracts
  const c = await deployAll(keyHash, subId, process.env.GORAL_IMAGE_BASE || 'http://127.0.0.1:8780/art', txs);
  const goral = c.goral;
  const dr = c.receipt;
  const d = await seed(goral, SERIES.fork, txs);
  await holderSeries(goral, txs);
  await createDrop(goral, SERIES.fork[0]!, txs);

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

  // 4. the relay's float and the x402 settlement accounts (VRF fees come from the subscription)
  const relay = relayKey();
  await rpc('anvil_setBalance', [relay.address, toHex(parseEther('0.1'))]);
  await rpc('anvil_setBalance', [facilitatorKey().address, toHex(parseEther('0.1'))]); // settles x402 payments
  await send('agent wallet 10 USDC (x402 gifts)', USDC, encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [agentKey().address, 10_000_000n] }));
  await send('relay float 50 USDC', USDC, encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [relay.address, 50_000_000n] }));

  const out: Deployment = { network: 'fork', chainId: 8453, goral, circles: c.circles, social: c.social, renderer: c.renderer, market: c.market, badges: c.badges, deployBlock: Number(dr.blockNumber), owner: deployer.address, vrf: { coordinator: VRF.coordinator, keyHash, subId: subId.toString(), forkKey: true }, series: d.series, sets: d.sets, deployedAt: new Date().toISOString(), txs };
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

/** Creates a VRF v2.5 subscription owned by the deployer and funds it with native ETH. */
async function createSubscription(fund: bigint) {
  const txs: Record<string, string> = {};
  const sim = await pub.simulateContract({ address: VRF.coordinator, abi: vrfCoordinatorAbi, functionName: 'createSubscription', account: deployer });
  const r = await send('VRF createSubscription', VRF.coordinator, encodeFunctionData({ abi: vrfCoordinatorAbi, functionName: 'createSubscription' }));
  // the id depends on the block; read it from the SubscriptionCreated event
  const ev = r.receipt.logs.find((l) => l.address.toLowerCase() === VRF.coordinator.toLowerCase());
  const subId = ev ? BigInt(ev.topics[1]!) : sim.result;
  txs.vrfCreateSubscription = r.hash;
  const f = await send(`VRF fund subscription ${formatEther(fund)} ETH`, VRF.coordinator, encodeFunctionData({ abi: vrfCoordinatorAbi, functionName: 'fundSubscriptionWithNative', args: [subId] }), fund);
  txs.vrfFund = f.hash;
  log(`  VRF subscription ${subId}`);
  return { subId, txs };
}

/** Goral, its renderer, GoralCircles and GoralSocial; both VRF consumers added to the subscription; KyberSwap's router
 * allowed for instant sells. */
async function deployAll(keyHash: Hex, subId: bigint, imageBase: string, txs: Record<string, string>) {
  const dep = async (label: string, abi: never, bytecode: Hex, args: unknown[]) => {
    const hash = await wallet.deployContract({ abi, bytecode, args: args as never, chain: wallet.chain, account: deployer });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== 'success') throw new Error(`${label} deploy reverted`);
    txs[`deploy_${label}`] = hash;
    gasLog[`deploy_${label}`] = r.gasUsed.toString();
    log(`  ${label} deployed at ${r.contractAddress} (gas ${r.gasUsed})`);
    return { address: getAddress(r.contractAddress!), receipt: r };
  };
  const g = await dep('Goral', goralAbi as never, goralBytecode, [deployer.address, USDC, VRF.coordinator, keyHash, subId]);
  txs.deploy = txs.deploy_Goral!;
  const renderer = (await dep('GoralRenderer', rendererAbi as never, rendererBytecode, [g.address, imageBase])).address;
  const circles = (await dep('GoralCircles', circlesAbi as never, circlesBytecode, [g.address, VRF.coordinator, keyHash, subId, true])).address;
  const badges = (await dep('GoralBadges', badgesAbi as never, badgesBytecode, [g.address])).address;
  const market = (await dep('GoralMarket', marketAbi as never, marketBytecode, [g.address])).address;
  const social = (await dep('GoralSocial', socialAbi as never, socialBytecode, [g.address])).address;
  await send('setRenderer', g.address, encodeFunctionData({ abi: goralAbi, functionName: 'setRenderer', args: [renderer] }));
  txs.addConsumerGoral = (await send('VRF addConsumer Goral', VRF.coordinator, encodeFunctionData({ abi: vrfCoordinatorAbi, functionName: 'addConsumer', args: [subId, g.address] }))).hash;
  txs.addConsumerCircles = (await send('VRF addConsumer GoralCircles', VRF.coordinator, encodeFunctionData({ abi: vrfCoordinatorAbi, functionName: 'addConsumer', args: [subId, circles] }))).hash;
  txs.sellRouter = (await send('setSellRouter KyberSwap', g.address, encodeFunctionData({ abi: goralAbi, functionName: 'setSellRouter', args: [KYBER_ROUTER, true] }))).hash;
  return { goral: g.address, receipt: g.receipt, badges, market, renderer, circles, social };
}

async function createDrop(goral: Address, series: typeof SERIES.fork[number], txs: Record<string, string>) {
  const start = (await pub.getBlock()).timestamp;
  txs.drop = (await send('create limited drop', goral, encodeFunctionData({
    abi: goralAbi, functionName: 'createDrop', args: [
      STOCKS.findIndex((s) => s.key === series.stock), series.cards, BigInt(Math.round(series.priceUsd * 1e6)),
      series.odds.weights as never, series.odds.multBps as never, `${series.stock} First Edition`, start, start + 7n * 86400n, 100,
    ],
  }))).hash;
}

/** The holder perk: holders-only series with better published odds (Goral.setSeriesGate). */
async function holderSeries(goral: Address, txs: Record<string, string>) {
  const n = Number(await pub.readContract({ address: goral, abi: goralAbi, functionName: 'seriesCount' }));
  for (const [i, h] of HOLDER_SERIES.entries()) {
    const stockId = STOCKS.findIndex((x) => x.key === h.stock);
    const r = await send(`createSeries ${h.name} (holders only)`, goral, encodeFunctionData({ abi: goralAbi, functionName: 'createSeries', args: [stockId, h.cards, BigInt(Math.round(h.priceUsd * 1e6)), h.odds.weights as never, h.odds.multBps as never, h.name] }));
    txs[`holderSeries_${i}`] = r.hash;
    txs[`holderGate_${i}`] = (await send(`setSeriesGate ${h.name}`, goral, encodeFunctionData({ abi: goralAbi, functionName: 'setSeriesGate', args: [n + i, stockId + 1] }))).hash;
  }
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
  const vrfFund = parseEther(process.env.GORAL_VRF_FUND_ETH || '0.002');
  const series = SERIES.mainnet;
  const stocks = [...new Set(series.map((s) => s.stock))];
  const eth = await pub.getBalance({ address: deployer.address });
  const usdc = await pub.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [deployer.address] });
  const gasPrice = await pub.getGasPrice();
  const needEth = gasPrice * 16_000_000n + vrfFund; // four deploys + seed + restock, plus the VRF subscription
  const needUsdc = BigInt(Math.round(seedUsd * stocks.length * 1e6));
  log(`Goral mainnet ${args.includes('--yes') ? 'DEPLOY' : 'dry run'} (reads only until --yes)`);
  log(`  deployer: ${deployer.address}`);
  log(`  has ${formatEther(eth)} ETH, ${formatUnits(usdc, 6)} USDC`);
  log(`  needs ≈ ${formatEther(needEth)} ETH (gas at ${formatUnits(gasPrice, 9)} gwei + ${formatEther(vrfFund)} ETH for the VRF subscription) and ${formatUnits(needUsdc, 6)} USDC (vault seed: $${seedUsd} of ${stocks.join(', ')})`);
  log(`  Chainlink VRF v2.5: coordinator ${VRF.coordinator}, 2 gwei lane ${VRF.keyHash2gwei} (${VRF.docs})`);
  if (args.includes('--sweep-only')) return sweep();
  if (!args.includes('--yes')) return log('Dry run only. Fund the deployer, then rerun with GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH and --yes.');
  if (process.env.GORAL_MAINNET !== 'I_UNDERSTAND_THIS_SPENDS_REAL_ETH') throw new Error('Refusing: set GORAL_MAINNET=I_UNDERSTAND_THIS_SPENDS_REAL_ETH');
  if (eth < needEth || usdc < needUsdc) throw new Error('Refusing: the deployer is short of ETH or USDC (see above)');
  const txs: Record<string, string> = {};
  const { subId, txs: subTxs } = await createSubscription(vrfFund);
  Object.assign(txs, subTxs);
  const c = await deployAll(VRF.keyHash2gwei, subId, process.env.GORAL_IMAGE_BASE || '', txs);
  const goral = c.goral;
  const dr = c.receipt;
  const d = await seed(goral, series, txs);
  await createDrop(goral, series[0]!, txs);
  await fillVault(goral, stocks, BigInt(Math.round(seedUsd * 1e6)), txs);
  const out: Deployment = { network: 'mainnet', chainId: 8453, goral, circles: c.circles, social: c.social, renderer: c.renderer, market: c.market, badges: c.badges, deployBlock: Number(dr.blockNumber), owner: deployer.address, vrf: { coordinator: VRF.coordinator, keyHash: VRF.keyHash2gwei, subId: subId.toString(), forkKey: false }, series: d.series, sets: d.sets, deployedAt: new Date().toISOString(), txs };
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
  log(`Verify: cd packages/contracts && forge verify-contract ${goral} src/Goral.sol:Goral --chain base --constructor-args $(cast abi-encode "constructor(address,address,address,bytes32,uint256)" ${deployer.address} ${USDC} ${VRF.coordinator} ${VRF.keyHash2gwei} ${subId})`);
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
