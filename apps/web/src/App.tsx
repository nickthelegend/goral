/* Goral web: the shell. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState } from 'react';
import { api, short, usd, type Health, type Pack, type Pull } from './api.ts';
import { baseAccountWallet, forkClient, forkWallet, mainnetClient, type Wallet } from './wallet.ts';
import { Packs, BinderPage, Flip } from './screens.tsx';
import { Rip } from './rip.tsx';
import { Agent } from './agent.tsx';
import { ErrorNote, Sheet } from './ui.tsx';
import { erc20Abi, getAddress } from 'viem';
import { USDC } from '@goral/core';

type Tab = 'packs' | 'binder' | 'flip' | 'agent';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'packs', label: 'Packs', icon: '◆' },
  { id: 'binder', label: 'Binder', icon: '▦' },
  { id: 'flip', label: 'Flip', icon: '⟲' },
  { id: 'agent', label: 'Agent', icon: '✦' },
];

const readTab = (): Tab => (['packs', 'binder', 'flip', 'agent'].includes(location.hash.slice(1)) ? (location.hash.slice(1) as Tab) : 'packs');
const attestedNow = () => { try { return localStorage.getItem('goral.attest') === '1'; } catch { return false; } };

export function App() {
  const [tab, setTab] = useState<Tab>(readTab());
  const [health, setHealth] = useState<Health | null>(null);
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [pulls, setPulls] = useState<Pull[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [bal, setBal] = useState<number | null>(null);
  const [ripping, setRipping] = useState<Pack | null>(null);
  const [flipId, setFlipId] = useState<number | null>(null);
  const [attest, setAttest] = useState(false);
  const [attested, setAttested] = useState(attestedNow());
  const [checks, setChecks] = useState([false, false, false]);
  const [walletErr, setWalletErr] = useState<unknown>(null);
  const [refresh, setRefresh] = useState(0);
  const attestResolve = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    const h = () => setTab(readTab());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const go = (t: Tab) => { location.hash = t; setTab(t); window.scrollTo({ top: 0 }); };

  useEffect(() => {
    api.health().then(setHealth).catch(setErr);
    const load = () => { api.packs().then(setPacks).catch(setErr); api.feed().then(setPulls).catch(() => {}); };
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  // the fork wallet reconnects by itself (its key is in this browser)
  useEffect(() => {
    if (health?.network === 'fork') { try { if (localStorage.getItem('goral.forkWallet')) setWallet(forkWallet()); } catch { /* storage blocked */ } }
  }, [health?.network]);

  useEffect(() => {
    if (!wallet || !health) return;
    const pub = health.network === 'fork' ? forkClient() : mainnetClient();
    const read = () => pub.readContract({ address: getAddress(USDC), abi: erc20Abi, functionName: 'balanceOf', args: [wallet.address] }).then((b) => setBal(Number(b) / 1e6)).catch(() => setBal(null));
    void read();
    const t = setInterval(read, 8000);
    return () => clearInterval(t);
  }, [wallet?.address, health?.network, refresh]);

  async function connect() {
    setWalletErr(null);
    try {
      if (!health) throw new Error('Server not reachable');
      setWallet(health.network === 'fork' ? forkWallet() : await baseAccountWallet(!/setup/i.test(health.paymaster)));
    } catch (e) { setWalletErr(e); }
  }
  async function fund() {
    if (!wallet) return;
    setWalletErr(null);
    try { await api.forkFund(wallet.address); setRefresh((x) => x + 1); } catch (e) { setWalletErr(e); }
  }
  const needAttest = () => {
    if (attestedNow()) return Promise.resolve(true);
    setAttest(true);
    return new Promise<boolean>((res) => { attestResolve.current = res; });
  };
  const closeAttest = (ok: boolean) => {
    if (ok) { try { localStorage.setItem('goral.attest', '1'); } catch { /* fine */ } setAttested(true); }
    setAttest(false);
    attestResolve.current?.(ok);
    attestResolve.current = null;
  };
  const network = health?.network ?? 'fork';

  return (
    <div className="app">
      <div className="space" aria-hidden />
      <header className="top">
        <a className="brand" href="#packs" onClick={() => go('packs')} aria-label="Goral home">
          <span className="mark">G</span><span className="word">goral</span>
        </a>
        <nav className="topnav" aria-label="Main">
          {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>{t.label}</button>)}
        </nav>
        <div className="wallet">
          <span className={`netpill ${network}`} title={health ? `block ${health.block}` : ''}>{network === 'fork' ? 'Base mainnet fork' : 'Base'}</span>
          {wallet ? (
            <>
              <span className="bal">{bal == null ? '…' : usd(bal)} <em>USDC</em></span>
              {network === 'fork' && (bal ?? 0) < 1 && <button className="btn small" onClick={fund}>Get test USDC</button>}
              <span className="addr mono" title={wallet.address}>{short(wallet.address)}</span>
            </>
          ) : <button className="btn small" onClick={connect}>{network === 'fork' ? 'Use fork wallet' : 'Sign in with Base'}</button>}
        </div>
      </header>
      {walletErr != null && <div className="page"><ErrorNote e={walletErr} /></div>}

      <main>
        {tab === 'packs' && <Packs packs={packs} err={err} pulls={pulls} network={network} onRip={(p) => (wallet ? setRipping(p) : void connect().then(() => setRipping(p)))} />}
        {tab === 'binder' && <BinderPage wallet={wallet} network={network} onConnect={connect} onFlip={(id) => { setFlipId(id); go('flip'); }} refreshKey={refresh} />}
        {tab === 'flip' && <Flip initial={flipId} network={network} />}
        {tab === 'agent' && <Agent address={wallet?.address ?? null} attested={attested} onRip={(s) => { const p = packs?.find((x) => x.id === s); if (p) setRipping(p); }} />}
      </main>

      <footer className="legal">
        <p><b>18+ only. Not for US persons</b> or anywhere paid random packs are restricted. Each card's expected value is below what you pay for it (see "What's inside"); buy packs for fun, not to make money. Cards hold Coinbase tokenized stock (economic exposure only, no shareholder rights). Not affiliated with or endorsed by Coinbase, Base or any company shown. {network === 'fork' ? 'This build runs on a local fork of Base mainnet: no real money moves.' : ''}</p>
      </footer>

      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)} aria-current={tab === t.id}><span className="ti">{t.icon}</span><span>{t.label}</span></button>)}
      </nav>

      {ripping && <Rip pack={ripping} wallet={wallet} network={network} needAttest={needAttest} onClose={() => { setRipping(null); setRefresh((x) => x + 1); }} onBinder={() => { setRipping(null); setRefresh((x) => x + 1); go('binder'); }} />}

      <Sheet open={attest} onClose={() => closeAttest(false)} title="Before your first pack">
        <div className="attest">
          {['I am 18 or older.', 'I am not a US person and not in the United States.', 'Buying random packs with a cash-value prize is allowed where I live, and I understand each card is worth less than its price on average.'].map((t, i) => (
            <label key={i} className="check"><input type="checkbox" checked={checks[i]} onChange={(e) => setChecks((c) => c.map((x, j) => (j === i ? e.target.checked : x)))} /><span>{t}</span></label>
          ))}
          <button className="btn big" disabled={!checks.every(Boolean)} onClick={() => closeAttest(true)}>Confirm</button>
        </div>
      </Sheet>
    </div>
  );
}
