/* Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState } from 'react';
import { formatUnits } from 'viem';
import { api, RARITY, RARITY_COLORS, type Pack } from './api.ts';
import type { Ctx } from './App.tsx';
import { CardView, Empty, ErrorNote, Obj, Skel, useLive } from './ui.tsx';
import { buyListingCalls, cancelListing, recoverTrade, tradeCall, tradeIdOf, waitCards } from './tx.ts';

export function DropClock({ drop, name }: { drop: NonNullable<Pack['drop']>; name?: string }) {
  const [wallTime, setWallTime] = useState(Date.now);
  const now = drop.chainTime + Math.max(0, Math.floor((wallTime - drop.observedAt) / 1000));
  useEffect(() => {
    const t = setInterval(() => setWallTime(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const upcoming = now < drop.startsAt;
  const seconds = Math.max(0, (upcoming ? drop.startsAt : drop.endsAt) - now);
  // over a day reads as days and hours ("6d 23h"); the last day ticks as hh:mm:ss
  const days = Math.floor(seconds / 86400);
  const clock = days > 0 ? `${days}d ${Math.floor(seconds / 3600) % 24}h`
    : [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((v) => String(v).padStart(2, '0')).join(':');
  return <div className="drop-clock"><b>{name ?? 'Limited drop'}</b><span>{drop.cap - drop.issued} / {drop.cap} left</span>
    <span>{drop.cap === drop.issued ? 'Sold out' : !seconds ? 'Closed' : `${upcoming ? 'Opens' : 'Ends'} in ${clock}`}</span></div>;
}

const usdc = (price: string) => formatUnits(BigInt(price), 6);

export function MarketPage({ ctx }: { ctx: Ctx }) {
  const market = useLive(api.market, [], 8000);
  const [rarity, setRarity] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [message, setMessage] = useState('');
  async function act(id: number, seller: string, price: string) {
    if (!ctx.wallet) return ctx.connect();
    if (!ctx.health) return;
    setBusy(true); setErr(null); setMessage('');
    try {
      const own = seller.toLowerCase() === ctx.wallet.address.toLowerCase();
      if (!own && !await ctx.needAttest()) return;
      const calls = own ? [await cancelListing(ctx.health, id)] : await buyListingCalls(ctx.health, ctx.wallet, id, seller, price);
      await ctx.wallet.send(calls);
      setMessage(own ? `Listing cancelled. Card #${id} is back in your binder.` : `Bought card #${id} for ${usdc(price)} USDC.`);
      market.reload(); ctx.refresh();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  const listings = market.v?.listings.filter((l) => rarity === null || l.card.rarity === rarity);
  return <div className="wrap collection"><header className="page-head between"><div><span className="eyebrow">Collector exchange</span><h1>Card market</h1>
    <p>Buy a specific card for USDC. Every share inside goes to its new holder.</p></div><Obj name="coin" size={80} /></header>
    <div className="row collection-links"><a className="btn line" href="#binder">List from binder</a><a className="btn line" href="#trade">Trade up</a></div>
    <ErrorNote err={market.err || err} />{message && <p role="status" className="note ok">{message}</p>}
    {!market.v && !market.err && <Skel h={240} />}
    {market.v && <><h2>Floor by rarity</h2><div className="market-floors">{market.v.floors.map((f, i) =>
      <button className="panel floor-choice" key={f.rarity} aria-pressed={rarity === i} onClick={() => setRarity(rarity === i ? null : i)}>
        <span><i className="dotc" style={{ background: RARITY_COLORS[i] }} /> {f.rarity}</span><b>{f.price ? usdc(f.price) + ' USDC' : 'No asks'}</b></button>)}</div>
      <h2>{rarity === null ? 'Listed cards' : RARITY[rarity] + ' listings'}</h2>
      {!listings?.length ? <Empty title="No cards listed" art="card">List a card from your binder to set an asking price.</Empty> :
        <div className="grid3">{listings.map(({ card, seller, price }) => <article key={card.id} className="panel market-card">
          <CardView c={{ id: card.id, stock: card.stock.key, rarity: card.rarity, rarityName: card.rarityName, mult: card.mult, valueUsd: card.valueUsd }} />
          <p>{card.units.toFixed(8)} {card.stock.symbol}</p><b>{usdc(price)} USDC</b>
          <button className="btn accent" disabled={busy} onClick={() => void act(card.id, seller, price)}>{seller.toLowerCase() === ctx.wallet?.address.toLowerCase() ? 'Cancel listing' : 'Buy card'}</button></article>)}</div>}</>}
  </div>;
}

export function TradePage({ ctx }: { ctx: Ctx }) {
  const [tier, setTier] = useState(0);
  const [ids, setIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [result, setResult] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const cards = ctx.binder?.cards.filter((c) => c.rarity === tier) ?? [];
  // open on the first rarity the binder can actually trade up (five or more cards), once it loads
  const picked = useRef(false);
  useEffect(() => {
    if (picked.current || !ctx.binder) return;
    picked.current = true;
    const ready = RARITY.slice(0, -1).findIndex((_, i) => ctx.binder!.cards.filter((c) => c.rarity === i).length >= 5);
    if (ready > 0) setTier(ready);
  }, [ctx.binder]);
  async function draw() {
    if (!ctx.wallet || !ctx.health) return;
    setBusy(true); setErr(null); setResult(null); setStatus('');
    try {
      if (!await ctx.needAttest()) return;
      const rs = await ctx.wallet.send([await tradeCall(ctx.health, ids)]);
      const pid = tradeIdOf(rs[rs.length - 1]!);
      setStatus(`Trade #${pid} is waiting for Chainlink VRF.`); setIds([]); ctx.refresh();
      const pack = await waitCards(pid);
      setResult(pack.cards[0]!.id); setStatus(''); ctx.refresh();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return <div className="wrap collection"><header className="page-head between"><div><span className="eyebrow">Binder workshop</span><h1>Trade up</h1>
    <p>Burn five cards of one rarity for one card a tier higher. Each input has a 20% chance to supply its stock and series.</p></div><Obj name="dice" size={80} /></header>
    <div className="row collection-links"><a className="btn line" href="#binder">Binder</a><a className="btn line" href="#market">Card market</a></div>
    <ErrorNote err={err || ctx.binderErr} />
    {ctx.binder?.pendingTrades.map((p) => <div className="panel" key={p.id}>
      <b>Trade #{p.id} · Awaiting VRF</b>
      <p className="fine">Your original cards can be recovered after {new Date(p.unlockAt * 1000).toLocaleString()} if the draw is still pending.</p>
      {Date.now() >= p.unlockAt * 1000 && <button className="btn line" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null);
        try { await ctx.wallet!.send([await recoverTrade(ctx.health!, p.id)]); ctx.refresh(); setStatus('Original cards restored.'); }
        catch (e) { setErr(e); } finally { setBusy(false); }
      }}>Recover five cards</button>}
    </div>)}
    {status && <p role="status" className="note">{status}</p>}
    {result && <p role="status" className="note ok">Drew card #{result}. <a href={`#flip/${result}`}>Verify the trade on Flip →</a></p>}
    {!ctx.wallet ? <Empty art="card" title="Choose cards from your binder" action={<button className="btn accent" onClick={ctx.connect}>Connect a wallet</button>} /> :
      !ctx.binder ? (ctx.binderErr ? null : <Skel h={220} />) : <section className="panel collection-form"><label htmlFor="trade-tier">Input rarity</label>
        <select className="input" id="trade-tier" value={tier} disabled={busy} onChange={(e) => { setTier(Number(e.target.value)); setIds([]); }}>
          {RARITY.slice(0, -1).map((r, i) => <option key={r} value={i}>{r} → {RARITY[i+1]}</option>)}</select>
        <div className="between"><h3>Select five cards</h3><span className="pill">{ids.length} / 5</span></div>
        {cards.length < 5 && <p className="muted">{cards.length ? `You have ${cards.length} of the 5 ${RARITY[tier]} cards a trade-up needs.` : `Your binder has no ${RARITY[tier]} cards.`} <a className="link" href="#packs">Rip a pack</a> or <a className="link" href="#market">buy on the market</a>.</p>}
        <div className="trade-options">{cards.map((c) => <label key={c.id}><input type="checkbox" checked={ids.includes(c.id)}
          disabled={busy || (!ids.includes(c.id) && ids.length === 5)} onChange={(e) => setIds(e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id))} />
          <span>{c.stock.key} #{c.id}</span><small>{c.nextUnits?.toFixed(8)} {c.stock.symbol} if drawn</small></label>)}</div>
        <button className="btn accent" disabled={busy || ids.length !== 5} onClick={() => void draw()}>Burn five · draw {RARITY[tier+1]}</button>
      </section>}
  </div>;
}
