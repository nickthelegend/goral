/* Goral web: Packs, Binder and Flip. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { encodeFunctionData, getAddress, type Hex } from 'viem';
import { goralAbi, withSuffix } from '@goral/core';
import { api, chance, short, usd, RARITY_COLORS, type Binder, type Card, type Pack, type PriceHistory, type Pull, type SetDef, type Verify } from './api.ts';
import type { Wallet } from './wallet.ts';
import { CardView, Empty, ErrorNote, PackView, Sheet, Tx, formatMult } from './ui.tsx';

// ------------------------------------------------------------------ Packs

export function Packs({ packs, err, onRip, pulls, network }: { packs: Pack[] | null; err: unknown; onRip: (p: Pack) => void; pulls: Pull[]; network: string }) {
  const [odds, setOdds] = useState<Pack | null>(null);
  const [sel, setSel] = useState(0);
  const swipe = useRef<number | null>(null);
  if (err) return <div className="page"><ErrorNote e={err} /></div>;
  if (!packs) return <div className="page"><div className="skeleton hero-sk" /><div className="skeleton row-sk" /></div>;
  if (!packs.length) return <div className="page"><Empty title="No packs yet" body="No series is live on this network." /></div>;
  const p = packs[sel] ?? packs[0]!;
  const top = p.rarities[7]!;
  return (
    <div className="page packs-page">
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Stock packs on Base</span>
          <h1>Rip a pack.<br /><span className="grad">Pull real stock.</span></h1>
          <p>Every card holds Coinbase tokenized stock. Hold it, trade it, or burn it for the shares' tokens. Odds are frozen on chain and anyone can re-derive any card.</p>
        </div>
        <div className="shelf-wrap">
          <div
            className="shelf" role="listbox" aria-label="Packs" style={{ ['--off' as string]: (packs.length - 1) / 2 - sel }}
            onPointerDown={(e) => { swipe.current = e.clientX; }}
            onPointerUp={(e) => {
              const dx = swipe.current == null ? 0 : e.clientX - swipe.current;
              swipe.current = null;
              if (Math.abs(dx) > 40) setSel((s) => Math.max(0, Math.min(packs.length - 1, s + (dx < 0 ? 1 : -1))));
            }}
          >
            {packs.map((x, i) => (
              <button key={x.id} role="option" aria-selected={i === sel} className={`shelf-item ${i === sel ? 'on' : ''}`} onClick={() => setSel(i)}>
                <PackView stock={x.stock.key} name={x.name} color={x.stock.color} tilt={(i - sel) * 6} />
              </button>
            ))}
          </div>
          <div className="dots" role="tablist" aria-label="Choose a pack">
            {packs.map((x, i) => (
              <button key={x.id} role="tab" aria-selected={i === sel} aria-label={x.name} className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>
                <img src={`/art/logos/${x.stock.key}.png`} alt="" />
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="buybar">
        <div className="buy-info">
          <span className="eyebrow">{p.stock.name} · {p.stock.symbol} {usd(p.stock.priceUsd)}</span>
          <h2>{p.name}</h2>
          <div className="chips">
            <span className="chip">{p.cards} cards</span>
            <span className="chip gold">{top.name} {formatMult(top.mult)}× · 1 in {top.oneIn.toLocaleString('en-US')}</span>
            <span className="chip">EV {(p.evBps / 100).toFixed(2)}% per card</span>
            <span className={`chip ${p.reserve.canBuy ? 'ok' : 'bad'}`}>{p.reserve.canBuy ? `Vault covers ${p.reserve.packsCovered.toLocaleString('en-US')} packs` : 'Sold out: restocking'}</span>
          </div>
          <PriceSpark stock={p.stock.key} color={p.stock.color} />
        </div>
        <div className="buy-cta">
          <button className="btn big" disabled={!p.reserve.canBuy || !p.live} onClick={() => onRip(p)}>Rip for {usd(p.priceUsd)}</button>
          <button className="btn ghost" onClick={() => setOdds(p)}>What's inside</button>
        </div>
      </section>

      <section className="feed">
        <div className="sec-head"><h3>Live pulls</h3><span className="muted">from PackOpened events on Base{network === 'fork' ? ' (fork)' : ''}</span></div>
        {pulls.length === 0 ? <p className="muted">No packs opened yet on this deployment. Be the first.</p> : (
          <ul className="pulls">
            {pulls.slice(0, 8).map((r) => (
              <li key={r.packId}>
                <span className="dot" style={{ background: RARITY_COLORS[r.best?.rarity ?? 0] }} />
                <span className="who">{r.name ?? short(r.to)}</span>
                <span className="what">pulled <b className={`r${r.best?.rarity}`}>{r.best?.name}</b> in pack #{r.packId}</span>
                <Tx hash={r.tx} network={network} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Sheet open={!!odds} onClose={() => setOdds(null)} title={`${odds?.name ?? ''}: odds per card`}>
        {odds && <OddsTable p={odds} />}
      </Sheet>
    </div>
  );
}

export function OddsTable({ p }: { p: Pack }) {
  return (
    <div className="odds">
      <table>
        <thead><tr><th>Rarity</th><th>Chance</th><th>Multiplier</th><th>Card holds</th></tr></thead>
        <tbody>
          {[...p.rarities].reverse().map((r, i) => (
            <tr key={r.name} className={`r${7 - i}`}>
              <td><span className="dot" style={{ background: RARITY_COLORS[7 - i] }} />{r.name}</td>
              <td>{chance(r.oneIn, r.weight)}</td>
              <td>{formatMult(r.mult)}×</td>
              <td>{usd(r.cardUsd)} <span className="muted">({r.units.toFixed(6)} {p.stock.symbol})</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small">Expected value per card: <b>{(p.evBps / 100).toFixed(2)}%</b> of what you paid for it, so on average you get back less than you pay. Odds hash <span className="mono">{p.oddsHash.slice(0, 18)}…</span> is fixed in the contract: nobody, including us, can change these odds. A pack only sells while the vault holds enough {p.stock.symbol} for every card in it to be a {p.rarities[7]!.name}.</p>
    </div>
  );
}

// ------------------------------------------------------------------ Binder

export function BinderPage({ wallet, network, onConnect, onFlip, refreshKey }: { wallet: Wallet | null; network: string; onConnect: () => void; onFlip: (id: number) => void; refreshKey: number }) {
  const [b, setB] = useState<Binder | null>(null);
  const [sets, setSets] = useState<SetDef[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const [open, setOpen] = useState<Card | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<{ msg: string; tx?: string } | null>(null);
  const [filter, setFilter] = useState('All');
  const load = () => wallet && api.binder(wallet.address).then(setB).catch(setErr);
  useEffect(() => { setB(null); void load(); api.sets().then(setSets).catch(() => {}); }, [wallet?.address, refreshKey]);
  if (!wallet) return <div className="page"><Empty title="Your binder" body="Connect a wallet to see the cards it holds and the stock inside them." action={<button className="btn" onClick={onConnect}>Connect</button>} /></div>;
  if (err) return <div className="page"><ErrorNote e={err} /></div>;
  if (!b) return <div className="page"><div className="skeleton hero-sk" /></div>;
  const stocks = ['All', ...new Set(b.cards.map((c) => c.stock.key))];
  const shown = filter === 'All' ? b.cards : b.cards.filter((c) => c.stock.key === filter);
  const STOCK_IDS = ['NVDA', 'TSLA', 'SPCX', 'AAPL'];

  async function tx(label: string, data: Hex) {
    if (!wallet) return;
    setBusy(label);
    setDone(null);
    try {
      const h = await api.health();
      const r = await wallet.send([{ to: getAddress(h.goral!), data: withSuffix(data, h.builderCodeValue) }]);
      setDone({ msg: `${label}: done`, tx: r[0]!.transactionHash });
      setOpen(null);
      await load();
    } catch (e) {
      setDone({ msg: `${label} failed: ${(e as Error).message.split('\n')[0]}` });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page binder-page">
      <section className="binder-head">
        <div>
          <span className="eyebrow">Binder · {b.name?.name ?? short(b.owner)}</span>
          <h1>{usd(b.totalUsd)}</h1>
          <span className="muted">{b.cards.length} cards, valued at the live Chainlink price</span>
        </div>
        <div className="seg" role="tablist">
          {stocks.map((s) => <button key={s} role="tab" aria-selected={filter === s} className={filter === s ? 'on' : ''} onClick={() => setFilter(s)}>{s}</button>)}
        </div>
      </section>
      {done && <div className={`note ${done.tx ? 'ok' : 'err'}`}>{done.msg} {done.tx && <Tx hash={done.tx} network={network} />}</div>}

      {sets.length > 0 && (
        <section className="sets">
          {sets.map((s) => {
            const need = s.stockIds.map((i) => STOCK_IDS[Number(i)]!);
            const pick = need.map((k) => b.cards.find((c) => c.stock.key === k && !c.setUsed));
            const have = pick.filter(Boolean).length;
            return (
              <div key={s.id} className="set">
                <div className="set-top"><b>{s.name}</b><span className="chip">+{Number(s.bonusBps) / 100}% stock</span></div>
                <div className="set-slots">{need.map((k, i) => <span key={k} className={`slot ${pick[i] ? 'got' : ''}`}><img src={`/art/logos/${k}.png`} alt={k} /></span>)}</div>
                <button className="btn small" disabled={have < need.length || !!busy} onClick={() => tx(`Claim ${s.name}`, encodeFunctionData({ abi: goralAbi, functionName: 'claimSet', args: [s.id, pick.map((c) => BigInt(c!.id))] }))}>{have < need.length ? `${have}/${need.length} collected` : busy === `Claim ${s.name}` ? 'Claiming…' : 'Claim set bonus'}</button>
              </div>
            );
          })}
        </section>
      )}

      {shown.length === 0 ? <Empty title="No cards yet" body="Rip a pack and your pulls land here, each one holding real stock." /> : (
        <section className="grid">
          {shown.map((c) => <CardView key={c.id} c={{ stock: c.stock.key, rarity: c.rarity, rarityName: c.rarityName, mult: c.mult, valueUsd: c.valueUsd, id: c.id }} size="sm" onClick={() => setOpen(c)} />)}
        </section>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `${open.stock.key} ${open.rarityName} #${open.id}` : ''}>
        {open && (
          <div className="card-detail">
            <CardView c={{ stock: open.stock.key, rarity: open.rarity, rarityName: open.rarityName, mult: open.mult, valueUsd: open.valueUsd, units: open.units, id: open.id }} size="md" />
            <dl>
              <dt>Holds</dt><dd>{open.units.toFixed(8)} {open.stock.symbol}</dd>
              <dt>Worth now</dt><dd>{usd(open.valueUsd)} <span className="muted">(Chainlink)</span></dd>
              <dt>Pulled from</dt><dd>{open.seriesName}, pack #{open.packId}, slot {open.slot + 1}</dd>
              <dt>Set bonus</dt><dd>{open.setUsed ? 'used' : 'available'}</dd>
            </dl>
            <div className="row gap wrap">
              <button className="btn" disabled={!!busy} onClick={() => tx('Redeem', encodeFunctionData({ abi: goralAbi, functionName: 'redeem', args: [BigInt(open.id)] }))}>{busy === 'Redeem' ? 'Redeeming…' : `Burn for ${open.stock.symbol}`}</button>
              <button className="btn ghost" onClick={() => { setOpen(null); onFlip(open.id); }}>Flip: verify</button>
            </div>
            <p className="small">Burning sends the {open.stock.symbol} to your wallet and destroys the card. Cards are ERC-721s: you can also hold or trade them anywhere.</p>
          </div>
        )}
      </Sheet>
    </div>
  );
}

// ------------------------------------------------------------------ Flip any card

export function Flip({ initial, network }: { initial: number | null; network: string }) {
  const [id, setId] = useState(initial ? String(initial) : '');
  const [v, setV] = useState<Verify | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const run = async (x = id) => {
    if (!x) return;
    setLoading(true);
    setErr(null);
    setV(null);
    try { setV(await api.verify(Number(x))); } catch (e) { setErr(e); } finally { setLoading(false); }
  };
  useEffect(() => { if (initial) { setId(String(initial)); void run(String(initial)); } }, [initial]);
  const rowOf = useMemo(() => (v ? v.table.findIndex((t) => v.roll >= t.from && v.roll <= t.to) : -1), [v]);
  return (
    <div className="page flip-page">
      <section className="flip-head">
        <span className="eyebrow">Provably fair</span>
        <h1>Don't trust it.<br /><span className="grad">Redo it.</span></h1>
        <p>Pick any card. We pull Pyth Entropy's own events, recompute the random number, roll each slot and walk the frozen odds. If it doesn't land on the same rarity, it says so.</p>
        <form className="flip-form" onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <label htmlFor="cid" className="sr">Card number</label>
          <input id="cid" inputMode="numeric" placeholder="Card #" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} />
          <button className="btn" disabled={!id || loading}>{loading ? 'Flipping…' : 'Flip'}</button>
        </form>
      </section>
      {err != null && <ErrorNote e={err} />}
      {v && (
        <section className="proof">
          <div className={`verdict ${v.match ? 'ok' : 'bad'}`}>{v.match ? `✓ Card #${v.card} re-derived: ${v.derived.name}. Matches the card on chain.` : `✗ Mismatch: derived ${v.derived.name}, on chain ${v.onChain.name}`}</div>
          <ol className="steps">
            <li><b>Entropy request #{v.entropy.sequence}</b><span className="mono">user contribution {v.entropy.userContribution.slice(0, 18)}…</span><Tx hash={v.entropy.requestTx} network={network} /></li>
            <li><b>Provider revelation</b><span className="mono">{v.entropy.providerRevelation.slice(0, 18)}…</span><Tx hash={v.entropy.revealTx} network={network} /></li>
            <li><b>random = keccak(user ‖ provider ‖ 0)</b><span className="mono">{v.recomputedRandom.slice(0, 26)}…</span><span className={v.recomputedRandom === v.storedRandom ? 'up' : 'down'}>{v.recomputedRandom === v.storedRandom ? 'same as stored' : 'differs'}</span></li>
            <li><b>Slot {v.slot + 1}: keccak(random, {v.slot}) mod 1,000,000</b><span className="mono big">{v.roll.toLocaleString('en-US')}</span></li>
          </ol>
          <table className="rolltable">
            <thead><tr><th>Rarity</th><th>Roll range</th><th>×</th></tr></thead>
            <tbody>
              {v.table.map((t, i) => (
                <tr key={t.name} className={i === rowOf ? 'hit' : ''}>
                  <td><span className="dot" style={{ background: RARITY_COLORS[i] }} />{t.name}</td>
                  <td className="mono">{t.from.toLocaleString('en-US')} – {t.to.toLocaleString('en-US')}</td>
                  <td>{formatMult(t.mult)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small">Odds hash <span className="mono">{v.oddsHash.slice(0, 22)}…</span> was fixed when "{v.series}" was created; the contract has no function that changes it.</p>
        </section>
      )}
    </div>
  );
}

/** The stock's real Chainlink rounds as a sparkline: the price the next pack is quoted at, and where it came from. */
function PriceSpark({ stock, color }: { stock: string; color: string }) {
  const [h, setH] = useState<PriceHistory | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setH(null); setErr(null);
    api.price(stock).then((x) => { if (live) setH(x); }).catch((e) => { if (live) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [stock]);
  if (err) return <p className="spark-note bad">Chainlink history unavailable: {err}</p>;
  if (!h) return <div className="spark loading" aria-label="Loading the Chainlink price history" />;
  const pts = h.points;
  if (pts.length < 2) return <p className="spark-note">Chainlink has only one round for this feed so far.</p>;
  const W = 320, H = 56, lo = Math.min(...pts.map((x) => x.p)), hi = Math.max(...pts.map((x) => x.p));
  const t0 = pts[0]!.t, t1 = pts[pts.length - 1]!.t;
  const xy = pts.map((x) => [((x.t - t0) / Math.max(1, t1 - t0)) * W, H - 4 - ((x.p - lo) / Math.max(1e-9, hi - lo)) * (H - 8)] as const);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const first = pts[0]!.p, last = pts[pts.length - 1]!.p, chg = ((last - first) / first) * 100;
  const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const gid = `sg-${stock}`;
  return (
    <figure className="spark" aria-label={`${stock} price from Chainlink: ${usd(first)} to ${usd(last)}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-hidden="true">
        <defs><linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        <path d={`${d} L${W} ${H} L0 ${H} Z`} fill={`url(#${gid})`} />
        <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <figcaption>
        <span className={chg >= 0 ? 'up' : 'down'}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)}%</span>
        <span className="muted">Chainlink · last {pts.length} rounds · {day(t0)}–{day(t1)} UTC</span>
      </figcaption>
    </figure>
  );
}
