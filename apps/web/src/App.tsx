/* Goral web: the shell. Desktop: Kuroko's stage nav. Phones: a bottom tab bar (Packs, Binder, Gifts, Community, Agent),
 * full-screen rips. Routes are hash routes so the app works from any static host and inside Farcaster / the Base App.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useCallback, useEffect, useState } from 'react';
import { api, short, usd, type Binder, type GiftPack, type Health, type Pack } from './api.ts';
import { baseAccountWallet, forkWallet, type Wallet } from './wallet.ts';
import { Icon, Logo, Sheet, useLive } from './ui.tsx';
import { Landing } from './landing.tsx';
import { Packs, OddsSheet } from './packs.tsx';
import { BinderPage } from './binder.tsx';
import { GiftsPage } from './gifts.tsx';
import { ClubsPage } from './clubs.tsx';
import { FeedPage, SharedPull } from './feed.tsx';
import { FlipPage } from './flip.tsx';
import { AgentPage } from './agent.tsx';
import { Rip, Statement } from './rip.tsx';
import { giftPackCalls } from './tx.ts';
import { isMiniApp, miniAppReady } from './share.ts';

import { Profile } from './profile.tsx';
import { MarketPage, TradePage } from './collect.tsx';

export interface Ctx {
  health: Health | null; packs: Pack[] | null; packsErr: unknown; wallet: Wallet | null; binder: Binder | null; binderErr: unknown;
  attested: boolean; connect: () => void; needAttest: () => Promise<boolean>; refresh: () => void;
}

const ATT_KEY = 'goral.attested';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

function useHash() {
  const [h, setH] = useState(() => location.hash.replace(/^#\/?/, ''));
  useEffect(() => {
    const f = () => { setH(location.hash.replace(/^#\/?/, '')); scrollTo({ top: 0 }); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
}

export function App() {
  const route = useHash();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [binder, setBinder] = useState<Binder | null>(null);
  const [binderErr, setBinderErr] = useState<unknown>(null);
  const [usdc, setUsdc] = useState<number | null>(null);
  const [attested, setAttested] = useState(read(ATT_KEY) === '1');
  const [stmt, setStmt] = useState<null | ((ok: boolean) => void)>(null);
  const [ripping, setRipping] = useState<{ pack: Pack; giftId?: number } | null>(null);
  const [picker, setPicker] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const { v: health, err: healthErr } = useLive(api.health, [tick], 20000);
  const { v: packs, err: packsErr } = useLive(api.packs, [tick], 20000);

  // the fork test wallet is remembered in this browser, so a reload keeps you signed in
  useEffect(() => { if (health?.network === 'fork' && !wallet && read('goral.wallet') === 'fork') setWallet(forkWallet()); }, [health?.network, wallet]);
  useEffect(() => { void miniAppReady(); void isMiniApp().then((m) => { if (m && !location.hash) location.hash = 'packs'; }); }, []);
  useEffect(() => {
    if (!wallet) return;
    setBinderErr(null);
    api.binder(wallet.address).then(setBinder).catch(setBinderErr);
    // card values follow the live Chainlink rounds
    const live = setInterval(() => { api.binder(wallet.address).then(setBinder).catch(() => {}); }, 15000);
    if (health?.network === 'fork') import('./wallet.ts').then(async ({ forkClient }) => {
      const { erc20Abi } = await import('viem');
      const b = await forkClient().readContract({ address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', abi: erc20Abi, functionName: 'balanceOf', args: [wallet.address] }).catch(() => null);
      setUsdc(b == null ? null : Number(b) / 1e6);
    });
    return () => clearInterval(live);
  }, [wallet, tick, health?.network]);

  const connect = () => setPicker(true);
  const needAttest = () => new Promise<boolean>((resolve) => {
    if (attested) return resolve(true);
    setStmt(() => (ok: boolean) => { setStmt(null); if (ok) { setAttested(true); write(ATT_KEY, '1'); } resolve(ok); });
  });
  const ctx: Ctx = { health, packs, packsErr, wallet, binder, binderErr, attested, connect, needAttest, refresh };

  const [base, arg] = route.split('/');
  const page = base || 'home';
  const navPage = ['market', 'trade', 'profile'].includes(page) ? 'binder' : page === 'pull' ? 'feed' : page;
  const ripSeries = (series: number) => { const p = packs?.find((x) => x.id === series); if (p) setRipping({ pack: p }); };
  const ripGift = (g: GiftPack) => { const p = packs?.find((x) => x.id === g.seriesId); if (p) setRipping({ pack: p, giftId: g.packId }); };

  const showFairness = page === 'how' || page === 'fair';
  useEffect(() => {
    if (showFairness) document.getElementById('how')?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [page, showFairness]);

  if (page === 'home' || showFairness) return <><Landing ctx={ctx} connectionError={Boolean(healthErr)} />{healthErr != null && <p className="note bad floating-err">The Goral server is unreachable: {(healthErr as Error).message}</p>}</>;

  const links: [string, string][] = [['packs', 'Packs'], ['binder', 'Binder'], ['market', 'Market'], ['gifts', 'Gifts'], ['clubs', 'Clubs'], ['feed', 'Community'], ['flip', 'Flip'], ['agent', 'Agent']];
  return (
    <>
      <nav className="nav" aria-label="Main">
        <div className="wrap">
          <a className="brand" href="#"><Logo />goral<i>.</i></a>
          <div className="nav-links">{links.map(([k, l]) => { const on = (page === 'market' ? 'market' : navPage) === k || (k === 'clubs' && page === 'club'); return <a key={k} href={`#${k}`} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>{l}</a>; })}</div>
          <div className="nav-right">
            {health && <span className="netpill"><span className="pulse"><i /></span>{health.network === 'fork' ? 'Base mainnet fork' : 'Base'}</span>}
            {wallet ? (
              <a className="wallet-chip" href="#profile" title="Your showcase"><span>{binder?.name ?? short(wallet.address)}</span>{usdc != null && <b>{usd(usdc)}</b>}<span className="avatar" aria-hidden="true" /></a>
            ) : <button className="btn bone sm" onClick={connect}>Connect</button>}
          </div>
        </div>
      </nav>

      <main className={`app ${page === 'home' ? 'home' : ''}`}>
        {healthErr != null && <div className="wrap" style={{ paddingTop: 16 }}><p className="note bad">The Goral server is unreachable: {(healthErr as Error).message}</p></div>}
        {page === 'packs' && <Packs key={arg} initialId={arg ? Number(arg) : undefined} ctx={ctx} onRip={(p) => setRipping({ pack: p })} />}
        {page === 'profile' && <Profile ctx={ctx} address={arg} />}
        {page === 'market' && <MarketPage ctx={ctx} />}
        {page === 'trade' && <TradePage ctx={ctx} />}
        {page === 'binder' && <BinderPage ctx={ctx} />}
        {page === 'gifts' && <GiftsPage ctx={ctx} onRipGift={ripGift} />}
        {(page === 'clubs' || page === 'club') && <ClubsPage ctx={ctx} id={page === 'club' && arg ? Number(arg) : undefined} />}
        {page === 'feed' && <FeedPage ctx={ctx} />}
        {page === 'pull' && (arg && /^\d+$/.test(arg) && Number.isSafeInteger(Number(arg))
          ? <SharedPull key={arg} id={Number(arg)} ctx={ctx} />
          : <p className="wrap note">Invalid pack link. <a href="#feed">Open community</a></p>)}
        {page === 'flip' && <FlipPage ctx={ctx} id={arg ? Number(arg) : undefined} />}
        {page === 'agent' && <AgentPage ctx={ctx} onRip={ripSeries} onSell={() => { location.hash = 'binder'; }} onGift={async (series, to, unlockAt) => {
          const p = packs?.find((x) => x.id === series);
          if (!p || !wallet || !health) return connect();
          if (!(await needAttest())) return;
          await wallet.send(await giftPackCalls(health, wallet, series, p.priceUsd, to, unlockAt));
          location.hash = 'gifts';
        }} />}
      </main>

      <nav className="tabbar" aria-label="Tabs">
        {([['packs', 'Packs', Icon.packs], ['binder', 'Binder', Icon.binder], ['gifts', 'Gifts', Icon.gift], ['feed', 'Community', Icon.feed], ['agent', 'Agent', Icon.agent]] as const).map(([k, l, Ic]) => (
          <a key={k} href={`#${k}`} className={navPage === k || (page === 'home' && k === 'packs') ? 'on' : ''} aria-label={l} title={l} aria-current={navPage === k ? 'page' : undefined}><Ic /></a>
        ))}
      </nav>

      {picker && (
        <Sheet title="Connect" onClose={() => setPicker(false)}>
          {health?.network === 'fork' ? (
            <>
              <p className="muted">This deployment runs on a local fork of Base mainnet. A test wallet lives in this browser and the fork gives it test USDC; no real money moves.</p>
              <div className="row" style={{ marginTop: 14 }}>
                <button className="btn accent" onClick={async () => { const w = forkWallet(); setWallet(w); write('goral.wallet', 'fork'); setPicker(false); }}>Use fork wallet</button>
                <button className="btn line" onClick={async () => { const w = wallet ?? forkWallet(); setWallet(w); write('goral.wallet', 'fork'); await api.forkFund(w.address); refresh(); setPicker(false); }}>Get test USDC</button>
              </div>
            </>
          ) : !health?.ok || !health.goral || healthErr ? <p role="status">Wallet setup requires a connected Goral deployment.</p> : (
            <>
              <p className="muted">Base Account: a passkey smart wallet. Packs are paid in USDC on Base{health?.paymaster === 'CDP' ? ' and gas is sponsored' : ''}.</p>
              <button className="btn accent" style={{ marginTop: 14 }} onClick={async () => { try { setWallet(await baseAccountWallet(health?.paymaster === 'CDP')); setPicker(false); } catch (e) { alert((e as Error).message); } }}>Sign in with Base</button>
            </>
          )}
        </Sheet>
      )}
      {stmt && <Statement onDone={() => stmt(true)} onCancel={() => stmt(false)} />}
      {ripping && health && <Rip pack={ripping.pack} health={health} wallet={wallet} giftPackId={ripping.giftId} onConnect={connect} needAttest={needAttest} onClose={() => { setRipping(null); refresh(); }} onBinder={() => { setRipping(null); refresh(); location.hash = 'binder'; }} />}
    </>
  );
}
export { OddsSheet };
