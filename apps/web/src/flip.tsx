/* Goral web: Flip any card. The Chainlink VRF proof is re-checked here from public data (the coordinator's request event,
 * the request block's hash, the fulfillment's proof), then the word, the roll and the rarity.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useState } from 'react';
import { RARITY_COLORS, api, type Verify } from './api.ts';
import { ErrorNote, Skel, Tx } from './ui.tsx';
import type { Ctx } from './App.tsx';

export function FlipPage({ ctx, id }: { ctx: Ctx; id?: number }) {
  const [q, setQ] = useState(id ? String(id) : '');
  const [v, setV] = useState<Verify | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = async (cid: number) => {
    setBusy(true); setErr(null); setV(null);
    try { setV(await api.verify(cid)); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  useEffect(() => { if (id) void run(id); }, [id]);
  const net = ctx.health?.network ?? 'fork';
  return (
    <div className="wrap" style={{ maxWidth: 900 }}>
      <header className="page-head">
        <span className="eyebrow">Provably fair</span>
        <h1>Don't trust it. Redo it.</h1>
        <p>Pick any card. We fetch Chainlink VRF's request and fulfillment, check the proof with the same math as the coordinator's VRF.sol, then derive the random word, the roll and the rarity against the odds frozen in the series.</p>
      </header>
      <form className="row" style={{ flexWrap: 'nowrap', marginBottom: 20 }} onSubmit={(e) => { e.preventDefault(); if (Number(q) > 0) { location.hash = `flip/${Number(q)}`; void run(Number(q)); } }}>
        <label htmlFor="cid" className="sr">Card number</label>
        <input id="cid" className="input" inputMode="numeric" placeholder="Card number, e.g. 12" value={q} onChange={(e) => setQ(e.target.value.replace(/\D/g, ''))} style={{ maxWidth: 260 }} />
        <button className="btn accent" disabled={!q || busy}>{busy ? <span className="spin" /> : null}Flip: verify</button>
      </form>
      <ErrorNote err={err} />
      {busy && <Skel h={300} />}
      {v && (
        <div style={{ display: 'grid', gap: 16, paddingBottom: 40 }}>
          <div className={`verdict ${v.match ? 'ok' : 'bad'}`} role="status">
            <span aria-hidden="true" className="verdict-mark">{v.match ? '✓' : '✗'}</span>
            {/* one text block, so the line wraps as a sentence on phones instead of splitting into flex columns */}
            <span>Card #{v.card} re-derived: <span className="dotc" style={{ background: RARITY_COLORS[v.derived.rarity], marginLeft: 2, marginRight: 6 }} />{v.derived.name}. {v.match ? 'Matches the card on chain.' : `On chain it says ${v.onChain.name}.`}</span>
          </div>
          <section className="panel">
            <h3>1 · The VRF proof</h3>
            <div className="proof" style={{ marginTop: 10 }}>
              <div className="kv"><span className="k">Coordinator</span><span className="v">{v.vrf.coordinator} (Chainlink VRFCoordinatorV2_5 on Base)</span></div>
              <div className="kv"><span className="k">Key hash</span><span className="v">{v.vrf.keyHash}{v.vrf.forkKey ? ' (a fork-only key registered on the real coordinator; mainnet uses Chainlink\'s lane)' : ''}</span></div>
              <div className="kv"><span className="k">Request id</span><span className="v">{v.vrf.requestId}</span></div>
              <div className="kv"><span className="k">preSeed · block</span><span className="v">{v.vrf.preSeed} · {v.vrf.requestBlock}</span></div>
              <div className="kv"><span className="k">Actual seed</span><span className="v">keccak(preSeed ‖ blockhash) = {v.vrf.actualSeed}</span></div>
              <div className="kv"><span className="k">Proof</span><span className="v">{v.vrf.proofOk ? '✓ verified here: u = c·pk + s·G, v = c·γ + s·H, c = hash(H, pk, γ, u, v)' : v.vrf.proofWhy ?? '✗'}</span></div>
              <div className="kv"><span className="k">Output</span><span className="v">keccak(3, γ) = {v.vrf.output}{v.vrf.outputMatchesEvent ? ' ✓ equals the coordinator\'s RandomWordsFulfilled' : ''}</span></div>
              <div className="kv"><span className="k">Transactions</span><span className="v">request <Tx hash={v.vrf.requestTx} network={net} /> · fulfil <Tx hash={v.vrf.fulfilTx} network={net} /></span></div>
            </div>
          </section>
          <section className="panel">
            <h3>2 · The word and the roll</h3>
            <div className="proof" style={{ marginTop: 10 }}>
              <div className="kv"><span className="k">Random word</span><span className="v">keccak(output, 0) = {v.recomputedRandom} {v.recomputedRandom === v.storedRandom ? '✓ = Goral\'s stored word' : '✗'}</span></div>
              <div className="kv"><span className="k">Slot {v.slot + 1} roll</span><span className="v">keccak(word, {v.slot}) mod 1,000,000 = {v.roll.toLocaleString('en-US')}</span></div>
            </div>
            {v.trade ? <div className="proof trade-proof">
              <h3>Trade-up draw</h3>
              <p>Each input covers {v.trade.weight.toLocaleString()} rolls ({v.trade.weight / 10000}%). The selected card supplies the stock and series. Its rarity rises one tier.</p>
              <p>Selected input #{v.trade.selected} · {(Number(v.trade.units) / 1e8).toFixed(8)} {v.trade.stock} at mint.</p>
              {v.trade.inputs.map((id, i) => <div className="kv" key={id}><span>Card #{id}{id === v.trade!.selected ? ' · selected' : ''}</span><span>{(i*v.trade!.weight).toLocaleString()} – {((i+1)*v.trade!.weight-1).toLocaleString()}</span></div>)}
            </div> : <><div className="roll-bar" aria-hidden="true">
              {v.table.map((t, i) => <span key={t.name} style={{ width: `${((t.to - t.from + 1) / 1e6) * 100}%`, minWidth: 2, background: RARITY_COLORS[i] }} />)}
              <i style={{ left: `${(v.roll / 1e6) * 100}%` }} />
            </div>
            <table className="odds-table" style={{ marginTop: 10 }}>
              <thead><tr><th>Rarity</th><th>Roll range</th><th className="r">×</th></tr></thead>
              <tbody>{v.table.map((t, i) => (
                <tr key={t.name} style={i === v.derived.rarity ? { background: 'var(--accent-soft)', fontWeight: 600 } : undefined}><td><span className="dotc" style={{ background: RARITY_COLORS[i] }} />{t.name}</td><td className="mono">{t.from.toLocaleString('en-US')} – {t.to.toLocaleString('en-US')}</td><td className="r">{t.mult}</td></tr>
              ))}</tbody>
            </table>
            <p className="fine odds-hash" style={{ marginTop: 10 }}>Odds hash {v.oddsHash}, fixed when "{v.series}" was created.</p></>}
          </section>
        </div>
      )}
    </div>
  );
}
