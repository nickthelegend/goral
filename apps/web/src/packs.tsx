/* Goral web: the pack shelf (Pokémon TCG Pocket's carousel and Courtyard's drop layout): a spotlit pack carousel, the
 * buy box with the live Chainlink price, the frozen odds and the vault, the live pulls rail, and the stock's community
 * coins from BaseStonk. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useMemo, useRef, useState } from 'react';
import { RARITY_COLORS, api, chance, usd, type Pack } from './api.ts';
import { Empty, ErrorNote, PackArt, Sheet, Skel, Spark, logoSrc, useLive } from './ui.tsx';
import { DropClock } from './collect.tsx';
import { PullRow } from './feed.tsx';
import type { Ctx } from './App.tsx';

export function Packs({ ctx, onRip, initialId }: { initialId?: number; ctx: Ctx; onRip: (p: Pack) => void }) {
  const { packs, packsErr } = ctx;
  const [sel, setSel] = useState(initialId ?? 0);
  const [odds, setOdds] = useState<Pack | null>(null);
  const feed = useLive(() => api.feed(ctx.wallet?.address), [ctx.wallet?.address], 8000);
  const touch = useRef<number | null>(null);
  const list = packs ?? [];
  const p = list[sel];
  const coins = useLive(() => (p ? api.coins(p.stock.key) : Promise.resolve(null)), [p?.stock.key], 0);

  if (packsErr) return <div className="wrap" style={{ paddingTop: 40 }}><ErrorNote err={packsErr} /></div>;
  if (!packs) return <section className="stage shelf"><div className="wrap"><Skel h={420} /><Skel h={420} /></div></section>;
  if (!p) return <div className="wrap" style={{ paddingTop: 40 }}><Empty title="No packs on sale">The contract has no series yet.</Empty></div>;
  const top = p.rarities[7]!;
  const holdsGate = p.holdersOnly ? (ctx.binder?.cards ?? []).some((c) => c.stock.key === p.holdersOnly) : true;
  const go = (d: number) => setSel((sel + d + list.length) % list.length);

  return (
    <>
      <section className="stage shelf stage-bg">
        <div className="floor" />
        <div className="wrap">
          <div>
            <div className="carousel" onTouchStart={(e) => (touch.current = e.touches[0]!.clientX)} onTouchEnd={(e) => { if (touch.current == null) return; const dx = e.changedTouches[0]!.clientX - touch.current; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); touch.current = null; }}>
              {list.map((x, i) => {
                const off = ((i - sel + list.length + Math.floor(list.length / 2)) % list.length) - Math.floor(list.length / 2);
                const vis = Math.abs(off) <= 1;
                return (
                  <button key={x.id} className="slot" aria-label={x.name} aria-hidden={!vis} tabIndex={vis ? 0 : -1} onClick={() => (off === 0 ? onRip(x) : setSel(i))}
                    style={{ transform: `translateX(${off * 58}%) scale(${off === 0 ? 1 : 0.74}) rotate(${off * 7}deg)`, opacity: vis ? (off === 0 ? 1 : 0.42) : 0, zIndex: 10 - Math.abs(off), pointerEvents: vis ? 'auto' : 'none' }}>
                    <PackArt stock={x.stock.key} holders={!!x.holdersOnly} />
                    {x.holdersOnly && <span className="pill accent holders">Holders only</span>}
                  </button>
                );
              })}
            </div>
            <div className="dots" role="tablist" aria-label="Choose a pack">
              {list.map((x, i) => (
                <button key={x.id} role="tab" aria-selected={i === sel} aria-label={x.name} className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>
                  <img src={logoSrc(x.stock.key)} alt="" />{x.holdersOnly && <span className="lock" aria-hidden="true">★</span>}
                </button>
              ))}
            </div>
          </div>

          <aside className="buybox" aria-label={`${p.name} details`}>
            <span className="eyebrow">{p.stock.name} · {p.stock.symbol} {p.stock.priceUsd == null ? 'no Chainlink price' : usd(p.stock.priceUsd)}</span>
            <h2 style={{ marginTop: 6 }}>{p.name}</h2>
            <div className="price-line"><b style={{ color: 'var(--on-stage)', fontSize: 22 }}>{usd(p.priceUsd)}</b> USDC · {p.cards} cards · each holds real {p.stock.symbol}</div>
            <div className="facts">
              <div className="fact"><div className="k">Top pull</div><div className="v gold">{top.name} {top.mult.toLocaleString('en-US')}×</div><div className="dim" style={{ fontSize: 12 }}>{chance(top.oneIn)} per card</div></div>
              <div className="fact"><div className="k">EV per card</div><div className="v">{(p.evBps / 100).toFixed(2)}%</div><div className="dim" style={{ fontSize: 12 }}>published by the contract</div></div>
              <div className="fact"><div className="k">Vault</div><div className="v">{p.reserve.canBuy ? `${p.reserve.packsCovered} pack${p.reserve.packsCovered === 1 ? '' : 's'}` : p.drop && (p.drop.issued === p.drop.cap || p.drop.chainTime >= p.drop.endsAt || p.drop.chainTime < p.drop.startsAt) ? 'Sale closed' : 'Restocking'}</div><div className="dim" style={{ fontSize: 12 }}>covered at five Grails each</div></div>
              <div className="fact"><div className="k">Draw</div><div className="v">Chainlink VRF</div><div className="dim" style={{ fontSize: 12 }}>v2.5 on Base</div></div>
            </div>
            {p.drop && <DropClock drop={p.drop} />}
            <Spark stock={p.stock.key} />
            {p.reserve.error && <p className="note" style={{ marginTop: 12 }}>{p.reserve.error}</p>}
            {p.holdersOnly && !holdsGate && <p className="note" style={{ marginTop: 12 }}>A holder perk: hold any {p.holdersOnly} card to buy this pack. Rip a {p.holdersOnly} Foil pack first.</p>}
            <div className="cta-row" style={{ marginTop: 16 }}>
              <button className="btn accent lg" disabled={!p.reserve.canBuy || !p.live || !holdsGate} onClick={() => onRip(p)}>Rip for {usd(p.priceUsd)}</button>
              <button className="btn ghost lg" onClick={() => setOdds(p)}>Odds</button>
            </div>
            <a className="fine" style={{ display: 'block', marginTop: 12, color: 'var(--on-stage-3)' }} href="#gifts">Or send it sealed to a friend →</a>
          </aside>
        </div>
      </section>

      <section className="section tight">
        <div className="wrap layout-rail">
          <div>
            <div className="between"><h2 style={{ fontSize: 30 }}>Live pulls</h2><a className="link" href="#feed">Community and leaderboards →</a></div>
            <p className="muted" style={{ marginTop: 6 }}>Every pack opened on Base{ctx.health?.network === 'fork' ? ' (mainnet fork)' : ''}, with on-chain reactions.</p>
            <div className="rail" style={{ marginTop: 16 }}>
              {feed.err ? <ErrorNote err={feed.err} /> : !feed.v ? <Skel h={240} /> : feed.v.pulls.length === 0 ? <Empty title="No packs opened yet">Be the first: rip one above.</Empty> : feed.v.pulls.slice(0, 6).map((r) => <PullRow key={r.packId} r={r} ctx={ctx} />)}
            </div>
          </div>
          <aside className="panel">
            <span className="eyebrow">Community coins · BaseStonk</span>
            <h3 style={{ marginTop: 6 }}>{p.stock.key} coins people launched</h3>
            {coins.err ? <ErrorNote err={coins.err} /> : !coins.v ? <Skel h={160} /> : (
              <>
                <p className="fine" style={{ marginTop: 4 }}>{coins.v.total.toLocaleString('en-US')} coins paired with {p.stock.symbol} on BaseStonk, biggest first.</p>
                <ul className="coin-list" style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
                  {coins.v.coins.slice(0, 5).map((c) => (
                    <li key={c.address} className="between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line-2)' }}>
                      <a href={c.url} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>{c.symbol}</a>
                      <span className="muted" style={{ fontSize: 13 }}>{c.marketcapUsd == null ? '—' : usd(c.marketcapUsd)} cap · {c.holders ?? '—'} holders</span>
                    </li>
                  ))}
                </ul>
                <a className="btn line sm" style={{ marginTop: 14 }} href={coins.v.launchUrl} target="_blank" rel="noreferrer">Launch your club's coin on BaseStonk</a>
              </>
            )}
          </aside>
        </div>
      </section>

      {odds && <OddsSheet p={odds} onClose={() => setOdds(null)} />}
    </>
  );
}

export function OddsSheet({ p, onClose }: { p: Pack; onClose: () => void }) {
  const ev = useMemo(() => (p.evBps / 100).toFixed(2), [p]);
  return (
    <Sheet title={`${p.name}: odds per card`} onClose={onClose}>
      <table className="odds-table">
        <thead><tr><th>Rarity</th><th>Chance</th><th className="r"><abbr title="Multiplier">Mult.</abbr></th><th className="r">Per card</th></tr></thead>
        <tbody>{p.rarities.map((r, i) => (
          <tr key={r.name}><td><span className="dotc" style={{ background: RARITY_COLORS[i] }} />{r.name}</td><td>{chance(r.oneIn, r.weight)}</td><td className="r">{r.mult.toLocaleString('en-US')}×</td><td className="r">{usd(r.cardUsd)}</td></tr>
        ))}</tbody>
      </table>
      <p className="fine" style={{ marginTop: 14 }}>Expected value per card: {ev}% of what you paid for it, so on average you get back less than you pay. Odds hash <span className="mono">{p.oddsHash.slice(0, 18)}…</span> was fixed when the series was created; no function changes it. A pack only sells while the vault holds enough {p.stock.symbol} for every card in it to be a Grail.</p>
    </Sheet>
  );
}
