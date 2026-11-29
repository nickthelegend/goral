/* Goral web: ripping a pack. Dragging across the tear strip is the buy: the wallet pays USDC (Chainlink VRF is paid by
 * Goral's subscription), VRF draws on chain, then the cards come out one at a time. A sealed gift rips the same way
 * with ripGift. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useRef, useState } from 'react';
import { RARITY_COLORS, chance, usd, type Health, type Pack, type PackCards } from './api.ts';
import { buyPackCalls, packIdOf, ripGiftCall, waitCards } from './tx.ts';
import type { Wallet } from './wallet.ts';
import { CardView, ErrorNote, Icon, PackArt, Tx } from './ui.tsx';
import { share } from './share.ts';

type Phase = 'ready' | 'signing' | 'drawing' | 'reveal' | 'done';

export function Rip({ pack, health, wallet, onClose, onBinder, needAttest, giftPackId, onConnect }: {
  pack: Pack; health: Health; wallet: Wallet | null; onClose: () => void; onBinder: () => void; needAttest: () => Promise<boolean>; giftPackId?: number; onConnect: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('ready');
  const [step, setStep] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [result, setResult] = useState<PackCards | null>(null);
  const [shown, setShown] = useState(0);
  const [tear, setTear] = useState(0);
  const [buyTx, setBuyTx] = useState<string | null>(null);
  const busy = useRef(false);
  const strip = useRef<HTMLDivElement>(null);

  async function go() {
    if (busy.current) return;
    busy.current = true;
    setErr(null);
    try {
      if (!wallet) throw new Error('Connect a wallet first');
      if (!(await needAttest())) throw new Error('Confirm the statement before ripping');
      setPhase('signing');
      setStep('Checking where you are…');
      let packId: number | null;
      if (giftPackId) {
        setStep('Ripping your gift…');
        const rs = await wallet.send([await ripGiftCall(health, giftPackId)]);
        setBuyTx(rs[rs.length - 1]!.transactionHash);
        packId = giftPackId;
      } else {
        const calls = await buyPackCalls(health, wallet, pack.id, pack.priceUsd);
        setStep(calls.length > 1 ? `Approving exactly ${usd(pack.priceUsd)} of USDC, then buying` : 'Buying the pack');
        const rs = await wallet.send(calls, (i) => setStep(calls.length > 1 && i === 0 ? `Approving ${usd(pack.priceUsd)} USDC (exact)…` : 'Buying the pack…'));
        packId = packIdOf(rs);
        setBuyTx(rs[rs.length - 1]!.transactionHash);
      }
      if (!packId) throw new Error('The buy went through but no PackBought event was found');
      setPhase('drawing');
      setStep('Chainlink VRF is drawing your cards on Base…');
      const r = await waitCards(packId, (rid) => setStep(`VRF request ${rid ? `${rid.slice(0, 10)}…` : ''}: waiting for the proof (3 confirmations)…`));
      setResult(r);
      setTear(1);
      setTimeout(() => setPhase('reveal'), 650);
    } catch (e) {
      setErr(e);
      setPhase('ready');
      setTear(0);
    } finally {
      busy.current = false;
    }
  }

  // drag the knob along the strip; past 85% it's a rip
  const down = (e: React.PointerEvent) => {
    if (phase !== 'ready') return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const b = strip.current!.getBoundingClientRect();
    const mv = (ev: PointerEvent) => setTear(Math.max(0, Math.min(1, (ev.clientX - b.left - 22) / (b.width - 44))));
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      const t = Math.max(0, Math.min(1, (ev.clientX - b.left - 22) / (b.width - 44)));
      if (t > 0.85) { setTear(1); void go(); } else setTear(0);
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  };

  const cards = result?.cards ?? [];
  const cur = cards[shown];
  const best = cards.reduce((a, c) => (c.rarity > (a?.rarity ?? -1) ? c : a), cards[0]);
  const r = (i: number) => pack.rarities[i];

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={`Rip ${pack.name}`}>
      <div className="bar">
        <div><span className="eyebrow">{pack.stock.name} · {pack.cards} cards · {usd(pack.priceUsd)}</span><b>{giftPackId ? `Gift pack #${giftPackId}` : pack.name}</b></div>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon.close /></button>
      </div>

      {(phase === 'ready' || phase === 'signing' || phase === 'drawing') && (
        <div className="rip-stage">
          <div className="spot" />
          <div className="rip-pack">
            <PackArt stock={pack.stock.key} holders={!!pack.holdersOnly} />
            <div ref={strip} className="tear-strip" onPointerDown={down} role="slider" aria-label="Drag to tear the pack open" aria-valuenow={Math.round(tear * 100)} aria-valuemin={0} aria-valuemax={100} tabIndex={0}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && phase === 'ready') { setTear(1); void go(); } }}>
              <span className="hint">{phase === 'ready' ? 'Drag to tear it open' : ''}</span>
              <span className="knob" style={{ transform: `translateX(${tear * (strip.current ? strip.current.clientWidth - 48 : 200)}px)` }}>→</span>
            </div>
          </div>
          {phase === 'ready' && (
            <>
              <h2 style={{ fontSize: 30 }}>{giftPackId ? 'Your gift is ready.' : 'Tear it open.'}</h2>
              <p className="muted" style={{ maxWidth: 420 }}>{giftPackId ? 'Ripping asks Chainlink VRF to draw your cards. You pay only gas.' : `The tear is the buy: ${usd(pack.priceUsd)} USDC, then Chainlink VRF draws every card on Base. EV ${(pack.evBps / 100).toFixed(2)}% per card: on average you get back less than you pay.`}</p>
              {!wallet && <button className="btn accent lg" onClick={onConnect}>Connect a wallet to rip</button>}
            </>
          )}
          {phase !== 'ready' && <p className="status-line"><span className="spin" />{step}</p>}
          {buyTx && <p className="fine">Bought in <Tx hash={buyTx} network={health.network} /></p>}
          <ErrorNote err={err} />
        </div>
      )}

      {phase === 'reveal' && cur && (
        <div className="rip-stage" onClick={() => (shown + 1 < cards.length ? setShown(shown + 1) : setPhase('done'))}>
          <div className="spot" />
          <div className="reveal" key={cur.id} style={{ ['--c' as string]: RARITY_COLORS[cur.rarity] }}>
            <div style={{ position: 'relative' }}>
              {cur.rarity >= 2 && <div className="burst" />}
              <CardView c={{ id: cur.id, stock: cur.stock, rarity: cur.rarity, rarityName: cur.rarityName, mult: cur.mult, units: cur.units, valueUsd: cur.valueUsd }} size="lg" />
            </div>
            <span className="eyebrow">{shown + 1} of {cards.length} · a real pull · {r(cur.rarity) ? chance(r(cur.rarity)!.oneIn, r(cur.rarity)!.weight) : ''}</span>
            <h2 style={{ color: RARITY_COLORS[cur.rarity] }}>{cur.rarityName} {cur.mult}×</h2>
            <p className="muted">{cur.units.toFixed(8)} {cur.stock}c in this card, about {usd(cur.valueUsd)} at the Chainlink price.</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn bone" onClick={(e) => { e.stopPropagation(); if (shown + 1 < cards.length) setShown(shown + 1); else setPhase('done'); }}>{shown + 1 < cards.length ? 'Next card' : 'See the pack total'}</button>
              {shown + 1 < cards.length && <button className="btn ghost" onClick={(e) => { e.stopPropagation(); setPhase('done'); }}>Skip</button>}
            </div>
          </div>
        </div>
      )}

      {phase === 'done' && result && (
        <div className="rip-stage">
          <div className="spot" />
          <span className="eyebrow">Pack total</span>
          <h2 style={{ fontSize: 56, letterSpacing: '-.04em' }}>{usd(result.totalUsd)}</h2>
          <p className="muted">from {usd(result.priceUsd)}, held as real {pack.stock.symbol} in your cards{best ? ` · best: ${best.rarityName} ${best.mult}×` : ''}</p>
          <div className="summary-grid">
            {cards.map((c) => <CardView key={c.id} c={{ id: c.id, stock: c.stock, rarity: c.rarity, rarityName: c.rarityName, mult: c.mult, valueUsd: c.valueUsd }} size="sm" />)}
          </div>
          <p className="fine" style={{ color: 'var(--on-stage-3)' }}>VRF request {result.requestId?.slice(0, 12)}… · opened in <Tx hash={result.openTx} network={health.network} /> · every card can be re-derived on the Flip tab</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn accent" onClick={() => share(result.packId, `${best?.rarityName} ${best?.mult}× ${pack.stock.key} from a ${usd(result.priceUsd)} Goral pack`)}><Icon.share className="" />Share the pull</button>
            {!giftPackId && <button className="btn bone" onClick={() => { setResult(null); setShown(0); setTear(0); setBuyTx(null); setPhase('ready'); }}>Rip another</button>}
            <button className="btn ghost" onClick={onBinder}>Open binder</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The age / US / jurisdiction statement, once per browser. */
export function Statement({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [a, setA] = useState([false, false, false]);
  return (
    <div className="overlay" style={{ zIndex: 95 }} role="dialog" aria-modal="true" aria-label="Before your first pack">
      <div className="rip-stage">
        <div className="statement">
          <h3 style={{ fontSize: 22 }}>Before your first pack</h3>
          <p className="muted" style={{ marginTop: 6, fontSize: 14 }}>Packs are random. Each card holds real tokenized stock; on average a card holds less than its share of the price.</p>
          {['I am 18 or older.', 'I am not a US person and not in the US or its territories.', 'Paid random packs are allowed where I live.'].map((t, i) => (
            <label key={i}><input type="checkbox" checked={a[i]} onChange={(e) => setA(a.map((x, k) => (k === i ? e.target.checked : x)))} />{t}</label>
          ))}
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn accent" disabled={!a.every(Boolean)} onClick={onDone}>Confirm</button>
            <button className="btn ghost" onClick={onCancel}>Not now</button>
          </div>
        </div>
      </div>
    </div>
  );
}
