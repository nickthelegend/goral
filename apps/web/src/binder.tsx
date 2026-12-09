/* Goral web: the binder. Cards valued at the live Chainlink price, sector sets, and each card's actions: sell for USDC
 * now (KyberSwap, quoted minimum), gift it (time-locked, to a Basename), burn it for the stock, or flip it.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useState } from 'react';
import { RARITY_COLORS, api, plural, short, usd, type Card, type SellQuote } from './api.ts';
import { listCalls, claimSetCall, giftCardCall, redeemCall, sellCall, soldUsdcOf } from './tx.ts';
import { CardView, Empty, ErrorNote, Sheet, Skel, SlideConfirm, Tx, useLive } from './ui.tsx';
import type { Ctx } from './App.tsx';

export function BinderPage({ ctx }: { ctx: Ctx }) {
  const [open, setOpen] = useState<Card | null>(null);
  const [filter, setFilter] = useState('All');
  const sets = useLive(() => api.sets(), [], 0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string } | null>(null);
  const b = ctx.binder;
  if (!ctx.wallet) return <div className="wrap" style={{ paddingTop: 40 }}><a className="btn line collection-links" href="#market">Browse card market</a><Empty art="card" title="Your binder lives in your wallet" action={<button className="btn accent" onClick={ctx.connect}>Connect a wallet</button>}>Cards are ERC-721s on Base; connect to see yours.</Empty></div>;
  if (ctx.binderErr) return <div className="wrap" style={{ paddingTop: 40 }}><ErrorNote err={ctx.binderErr} /></div>;
  if (!b) return <div className="wrap" style={{ paddingTop: 40 }}><Skel h={400} /></div>;
  const stocks = ['All', ...new Set(b.cards.map((c) => c.stock.key))];
  const shown = b.cards.filter((c) => filter === 'All' || c.stock.key === filter);
  const stockIds = ['NVDA', 'TSLA', 'SPCX', 'AAPL'];

  async function claim(setId: number, ids: number[]) {
    try {
      const rs = await ctx.wallet!.send([await claimSetCall(ctx.health!, setId, ids)]);
      setMsg({ ok: true, text: 'Set claimed: every card in it holds 10% more stock.', tx: rs[0]!.transactionHash });
      ctx.refresh();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }

  return (
    <div className="wrap">
      <header className="page-head between">
        <div>
          <span className="eyebrow">Binder · {b.name ?? short(b.owner)}</span>
          <h1>{usd(b.totalUsd)}</h1>
          <p>{plural(b.cards.length, 'card')}, valued at the live Chainlink price of the stock inside each.</p>
        </div>
        <div className="seg" role="tablist">{stocks.map((s) => <button key={s} className={filter === s ? 'on' : ''} onClick={() => setFilter(s)}>{s}</button>)}</div>
      </header>
      <div className="row collection-links"><a className="btn line" href={`#profile/${b.owner}`}>Profile</a><a className="btn line" href="#trade">Trade up</a><a className="btn line" href="#market">Card market</a></div>
      {msg && <p className={`note ${msg.ok ? 'ok' : 'bad'}`} style={{ marginBottom: 14 }}>{msg.text} {msg.tx && <Tx hash={msg.tx} network={ctx.health!.network} />}</p>}

      {sets.v && sets.v.length > 0 && (
        <div className="grid3" style={{ marginBottom: 22 }}>
          {sets.v.map((s) => {
            const need = s.stockIds.map((i) => stockIds[i]!);
            const pick = need.map((k) => b.cards.find((c) => c.stock.key === k && !c.setUsed));
            const done = pick.every(Boolean);
            return (
              <div key={s.id} className="panel" style={{ padding: 16 }}>
                <div className="between"><b>{s.name}</b><span className="pill accent">+{s.bonusBps / 100}% stock</span></div>
                <div className="row" style={{ marginTop: 10 }}>{need.map((k, i) => <span key={k} className={`pill ${pick[i] ? 'ok' : ''}`}>{k}</span>)}</div>
                <button className="btn sm wide" style={{ marginTop: 12 }} disabled={!done} onClick={() => void claim(s.id, pick.map((c) => c!.id))}>{done ? 'Claim set bonus' : `${pick.filter(Boolean).length}/${need.length} collected`}</button>
              </div>
            );
          })}
        </div>
      )}

      {shown.length === 0 ? <Empty art="pack2" title="No cards yet" action={<a className="btn accent" href="#packs">Rip a pack</a>}>Every pack gives you cards holding real stock.</Empty> : (
        <div className="binder-grid" style={{ paddingBottom: 40 }}>
          {shown.map((c) => (
            <div key={c.id}>
              <CardView c={{ id: c.id, stock: c.stock.key, rarity: c.rarity, rarityName: c.rarityName, mult: c.mult, valueUsd: c.valueUsd }} onClick={() => setOpen(c)} />
              <div className="card-meta"><span>#{c.id}</span><span>{c.setUsed ? 'set ✓' : c.seriesName.replace(' Foil', '')}</span></div>
            </div>
          ))}
        </div>
      )}
      {open && <CardSheet c={open} ctx={ctx} onClose={() => setOpen(null)} onDone={(t) => { setOpen(null); setMsg(t); ctx.refresh(); }} />}
    </div>
  );
}

function CardSheet({ c, ctx, onClose, onDone }: { c: Card; ctx: Ctx; onClose: () => void; onDone: (m: { ok: boolean; text: string; tx?: string }) => void }) {
  const [mode, setMode] = useState<'info' | 'sell' | 'gift' | 'burn' | 'list'>('info');
  const [q, setQ] = useState<SellQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [price, setPrice] = useState('');
  const [to, setTo] = useState('');
  const [when, setWhen] = useState('');
  const h = ctx.health!;
  useEffect(() => {
    if (mode !== 'sell') return;
    setQ(null); setErr(null);
    api.sellQuote(c.id).then(setQ).catch(setErr);
  }, [mode, c.id]);
  const run = async (f: () => Promise<{ text: string; tx: string }>) => {
    setBusy(true); setErr(null);
    try { const r = await f(); onDone({ ok: true, ...r }); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <Sheet title={`${c.stock.key} ${c.rarityName} #${c.id}`} onClose={onClose}>
      <div className="grid2 card-sheet" style={{ alignItems: 'start' }}>
        <div className="card-sheet-art"><CardView c={{ id: c.id, stock: c.stock.key, rarity: c.rarity, rarityName: c.rarityName, mult: c.mult, units: c.units, valueUsd: c.valueUsd }} /></div>
        <div>
          <div className="proof">
            <div className="kv"><span className="k">Holds</span><span className="v">{c.units.toFixed(8)} {c.stock.symbol}</span></div>
            {/* while selling, gifting or burning, the card itself shows its worth; the history rows step aside */}
            {mode === 'info' && <>
              <div className="kv"><span className="k">Worth now</span><span className="v">{usd(c.valueUsd)} (Chainlink)</span></div>
              <div className="kv"><span className="k">Worth at pull</span><span className="v">{usd(c.pulledAtUsd)}</span></div>
              <div className="kv"><span className="k">Pulled from</span><span className="v">{c.seriesName}, pack #{c.packId}, slot {c.slot + 1}</span></div>
            </>}
          </div>
          {mode === 'info' && (
            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn accent" onClick={async () => { if (await ctx.needAttest()) setMode('sell'); }}>Sell for USDC</button>
              <button className="btn line" onClick={() => setMode('list')}>List on market</button>
              <button className="btn line" onClick={() => setMode('gift')}>Gift</button>
              <button className="btn line" onClick={() => setMode('burn')}>Burn for {c.stock.symbol}</button>
              <a className="btn line" href={`#flip/${c.id}`}>Flip: verify</a>
            </div>
          )}
          {mode === 'list' && <form className="collection-form" onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              if (!await ctx.needAttest()) throw new Error('Listing cancelled.');
              const rs = await ctx.wallet!.send(await listCalls(h, c.id, price));
              return { text: `Card #${c.id} listed for ${price} USDC.`, tx: rs[rs.length - 1]!.transactionHash };
            });
          }}>
            <label htmlFor="ask">Asking price in USDC</label>
            <input className="input" id="ask" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="1.00" required />
            <p className="fine">Your card waits in escrow. Its buyer receives all {c.units.toFixed(8)} {c.stock.symbol}. You can cancel until it sells.</p>
            <button className="btn accent" disabled={busy || !/^\d+(\.\d{1,6})?$/.test(price) || Number(price) <= 0}>List card</button>
          </form>}
          {mode === 'sell' && (
            <div style={{ marginTop: 16 }}>
              {!q && !err && <p className="status-line" style={{ justifyContent: 'flex-start', color: 'var(--ink-2)' }}><span className="spin" />Quoting {c.stock.symbol} → USDC on KyberSwap…</p>}
              {q && <p className="note">KyberSwap quotes <b>{usd(q.quotedUsdc, 4)}</b> USDC. The sale reverts unless at least <b>{usd(q.minUsd, 4)}</b> comes back ({q.slippageBps / 100}% tolerance). Burning and swapping happen in one transaction.</p>}
              <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                <SlideConfirm disabled={!q} busy={busy} label={q ? <>Slide to sell · at least <b>{usd(q.minUsd, 4)}</b> USDC</> : 'Waiting for a quote…'}
                  onConfirm={() => void run(async () => { const rs = await ctx.wallet!.send([await sellCall(h, c.id, q!.router, q!.data, q!.minUsdcOut)]); const got = soldUsdcOf(rs[0]!); return { text: got == null ? `Sold card #${c.id} for USDC.` : `Sold card #${c.id} for ${usd(got, 4)} USDC (at least ${usd(q!.minUsd, 4)} was guaranteed).`, tx: rs[0]!.transactionHash }; })} />
                <button className="btn line" onClick={() => setMode('info')}>Back</button>
              </div>
            </div>
          )}
          {mode === 'gift' && (
            <div style={{ marginTop: 16, display: 'grid', gap: 12 }}>
              <div className="field"><label htmlFor="gto">To (a Basename or 0x address)</label><input id="gto" className="input" placeholder="jesse.base.eth" value={to} onChange={(e) => setTo(e.target.value)} /></div>
              <div className="field"><label htmlFor="gwhen">Unlocks (optional)</label><input id="gwhen" className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></div>
              <p className="fine">Until it unlocks the card waits in Goral and you can take it back.</p>
              <div className="row">
                <button className="btn accent" disabled={!to || busy} onClick={() => void run(async () => {
                  const addr = /^0x[0-9a-fA-F]{40}$/.test(to) ? to : (await api.resolve(to)).address;
                  const unlock = when ? Math.floor(new Date(when).getTime() / 1000) : 0;
                  const rs = await ctx.wallet!.send([await giftCardCall(h, c.id, addr, unlock)]);
                  return { text: `Card #${c.id} sent to ${to}${unlock ? `, unlocking ${new Date(unlock * 1000).toLocaleString()}` : ''}.`, tx: rs[0]!.transactionHash };
                })}>{busy ? <span className="spin" /> : null}Send gift</button>
                <button className="btn line" onClick={() => setMode('info')}>Back</button>
              </div>
            </div>
          )}
          {mode === 'burn' && (
            <div style={{ marginTop: 16 }}>
              <p className="note">Burning destroys the card and sends its {c.units.toFixed(8)} {c.stock.symbol} to your wallet. This can't be undone.</p>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn" style={{ background: RARITY_COLORS[6] }} disabled={busy} onClick={() => void run(async () => { const rs = await ctx.wallet!.send([await redeemCall(h, c.id)]); return { text: `Burned card #${c.id}: ${c.units.toFixed(8)} ${c.stock.symbol} is in your wallet.`, tx: rs[0]!.transactionHash }; })}>{busy ? <span className="spin" /> : null}Burn for {c.stock.symbol}</button>
                <button className="btn line" onClick={() => setMode('info')}>Back</button>
              </div>
            </div>
          )}
          <ErrorNote err={err} />
        </div>
      </div>
    </Sheet>
  );
}
