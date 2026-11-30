/* Goral web: ripping a pack. Dragging across the tear strip is the buy: the wallet pays USDC (Chainlink VRF is paid by
 * Goral's subscription), VRF draws on chain, then the cards come out one at a time. A sealed gift rips the same way
 * with ripGift. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RARITY_COLORS, api, chance, usd, type Health, type Pack, type PackCards, type Verify } from './api.ts';
import { buyPackCalls, packIdOf, ripGiftCall, waitCards } from './tx.ts';
import type { Wallet } from './wallet.ts';
import { CardView, ErrorNote, Icon, PackArt, Tx, packSrc } from './ui.tsx';
import { MemeSheet } from './meme.tsx';

type Phase = 'ready' | 'signing' | 'drawing' | 'flash' | 'reveal' | 'done';
const EASE = [0.2, 0.7, 0.2, 1] as const;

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
  const [meme, setMeme] = useState(false);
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
      setPhase('flash');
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

  const reduce = useReducedMotion();
  useEffect(() => {
    if (phase !== 'flash') return;
    const t = setTimeout(() => setPhase('reveal'), reduce ? 300 : 1900);
    return () => clearTimeout(t);
  }, [phase, reduce]);
  const cards = result?.cards ?? [];
  const cur = cards[shown];
  const best = cards.reduce((a, c) => (c.rarity > (a?.rarity ?? -1) ? c : a), cards[0]);
  // the flash is lavender; it turns gold only when the pack holds an Epic or better (gold is kept for rare moments)
  const flashC = best && best.rarity >= 4 ? '#e3bd6b' : '#b9adff';
  const r = (i: number) => pack.rarities[i];

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={`Rip ${pack.name}`}>
      <div className="bar">
        <div><span className="eyebrow">{pack.stock.name} · {pack.cards} cards · {usd(pack.priceUsd)}</span><b>{giftPackId ? `Gift pack #${giftPackId}` : pack.name}</b></div>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon.close /></button>
      </div>

      {(phase === 'ready' || phase === 'signing' || phase === 'drawing' || phase === 'flash') && (
        <div className="rip-stage">
          <div className="spot" />
          <motion.div className={`rip-pack ${phase === 'drawing' ? 'drawing' : ''}`} animate={phase === 'flash' && !reduce ? { scale: [1, 1.06, 0.92], rotate: [0, -2, 2, 0] } : phase === 'drawing' && !reduce ? { y: [0, -6, 0] } : { scale: 1 }} transition={phase === 'drawing' ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.6, ease: EASE }}>
            <div className="pack-bottom"><PackArt stock={pack.stock.key} holders={!!pack.holdersOnly} /></div>
            <motion.div className="pack-top" aria-hidden="true" animate={tear === 1 && phase !== 'ready' && !reduce ? { y: -150, x: 70, rotate: 24, opacity: 0 } : { y: 0, x: 0, rotate: 0, opacity: 1 }} transition={{ duration: 0.75, ease: EASE }}>
              <PackArt stock={pack.stock.key} holders={!!pack.holdersOnly} />
            </motion.div>
            {/* lavender light leaking from the tear: grows as you drag, bursts once torn, breathes while VRF draws */}
            <div className={`light-leak ${phase !== 'ready' ? 'open' : ''}`} aria-hidden="true" style={{ ['--t' as string]: phase === 'ready' ? tear : 1 }} />
            <div className="foil-sheen" aria-hidden="true" style={{ WebkitMaskImage: `url(${packSrc(pack.stock.key)})`, maskImage: `url(${packSrc(pack.stock.key)})` }} />
            {phase === 'ready' && (
              <div ref={strip} className="tear-strip" onPointerDown={down} role="slider" aria-label="Drag to tear the pack open" aria-valuenow={Math.round(tear * 100)} aria-valuemin={0} aria-valuemax={100} tabIndex={0}
                onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && phase === 'ready') { setTear(1); void go(); } }}>
                <span className="tear-fill" style={{ width: `${tear * 100}%` }} />
                <span className="hint">{phase === 'ready' ? 'Drag to tear it open' : ''}</span>
                <span className="knob" style={{ transform: `translateX(${tear * (strip.current ? strip.current.clientWidth - 48 : 200)}px)` }}>→</span>
              </div>
            )}
          </motion.div>
          {phase === 'ready' && (
            <>
              <h2 style={{ fontSize: 30 }}>{giftPackId ? 'Your gift is ready.' : 'Tear it open.'}</h2>
              <p className="muted" style={{ maxWidth: 420 }}>{giftPackId ? 'Ripping asks Chainlink VRF to draw your cards. You pay only gas.' : `Tearing is buying: ${usd(pack.priceUsd)} USDC, then Chainlink VRF draws every card on Base. EV ${(pack.evBps / 100).toFixed(2)}% per card: on average you get back less than you pay.`}</p>
              {!wallet && <button className="btn accent lg" onClick={onConnect}>Connect a wallet to rip</button>}
            </>
          )}
          {(phase === 'signing' || phase === 'drawing') && <p className="status-line"><span className="spin" />{step}</p>}
          {phase === 'flash' && result && best && (
            <div className="flash-copy">
              <span className="eyebrow">VRF word {result.random ? `${result.random.slice(0, 10)}…${result.random.slice(-6)}` : ''} · request {result.requestId?.slice(0, 10)}…</span>
              <h2 style={{ color: best.rarity >= 4 ? 'var(--gold)' : '#fff' }}>{best.rarity >= 5 ? `A ${best.rarityName} is in here.` : best.rarity >= 2 ? 'Something shiny…' : 'Five cards. Real stock.'}</h2>
            </div>
          )}
          {buyTx && <p className="fine">Bought in <Tx hash={buyTx} network={health.network} /></p>}
          <ErrorNote err={err} />
          <AnimatePresence>
            {phase === 'flash' && best && !reduce && (
              <motion.div key="flash" className={`rarity-flash r${best.rarity} ${best.rarity >= 4 ? 'gold' : ''}`} style={{ ['--c' as string]: flashC }}
                initial={{ opacity: 0 }} animate={{ opacity: [0, Math.min(1, 0.35 + best.rarity * 0.1), 0.25] }} exit={{ opacity: 0 }} transition={{ duration: 1.5, ease: EASE }} aria-hidden="true">
                {best.rarity >= 4 && <div className="rays" />}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {phase === 'reveal' && cur && result && (
        <div className="rip-stage" onClick={() => (shown + 1 < cards.length ? setShown(shown + 1) : setPhase('done'))}>
          <div className="spot" />
          <div className="reveal" key={cur.id} style={{ ['--c' as string]: RARITY_COLORS[cur.rarity] }}>
            <div className="reveal-card">
              {cur.rarity >= 2 && <div className="burst" />}
              <FlipCard back={<CardBack slot={cur.slot} requestId={result.requestId} random={result.random} />} reduce={!!reduce}>
                <CardView c={{ id: cur.id, stock: cur.stock, rarity: cur.rarity, rarityName: cur.rarityName, mult: cur.mult, units: cur.units, valueUsd: cur.valueUsd }} size="lg" />
              </FlipCard>
            </div>
            <span className="eyebrow">{shown + 1} of {cards.length} · a real pull · {r(cur.rarity) ? chance(r(cur.rarity)!.oneIn, r(cur.rarity)!.weight) : ''}</span>
            <h2 style={{ color: RARITY_COLORS[cur.rarity] }}>{cur.rarityName} {cur.mult}×</h2>
            <p className="muted">{cur.units.toFixed(8)} {cur.stock}c in this card, about {usd(cur.valueUsd)} at the Chainlink price.</p>
            <VerifyLine cardId={cur.id} />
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
            <button className="btn accent" onClick={() => setMeme(true)}><Icon.share className="" />Share the pull</button>
            {!giftPackId && <button className="btn bone" onClick={() => { setResult(null); setShown(0); setTear(0); setBuyTx(null); setPhase('ready'); }}>Rip another</button>}
            <button className="btn ghost" onClick={onBinder}>Open binder</button>
          </div>
        </div>
      )}
      {meme && result && <MemeSheet packId={result.packId} text={`${best?.rarityName} ${best?.mult}× ${pack.stock.key} from a ${usd(result.priceUsd)} pack`} onClose={() => setMeme(false)} />}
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

/** A card that starts face down (its VRF facts on the back) and turns over. */
function FlipCard({ back, children, reduce }: { back: React.ReactNode; children: React.ReactNode; reduce: boolean }) {
  return (
    <div className="flip3d">
      <motion.div className="flip3d-in" initial={{ rotateY: reduce ? 0 : 180 }} animate={{ rotateY: 0 }} transition={{ delay: reduce ? 0 : 1.1, duration: reduce ? 0 : 0.8, ease: EASE }}>
        <div className="flip3d-front">{children}</div>
        <div className="flip3d-back">{back}</div>
      </motion.div>
    </div>
  );
}

function CardBack({ slot, requestId, random }: { slot: number; requestId: string | null; random?: string }) {
  return (
    <div className="card-back">
      <span className="mark" style={{ width: 54, height: 54, fontSize: 34 }}>ג</span>
      <dl>
        <div><dt>Chainlink VRF request</dt><dd>{requestId ? `${requestId.slice(0, 12)}…${requestId.slice(-6)}` : '—'}</dd></div>
        <div><dt>Random word</dt><dd>{random ? `${random.slice(0, 12)}…${random.slice(-6)}` : '—'}</dd></div>
        <div><dt>Slot</dt><dd>{slot + 1} · roll = keccak(word, {slot}) mod 10⁶</dd></div>
      </dl>
    </div>
  );
}

/** Re-checks this card's draw (VRF proof, word, roll) from public chain data, live, under the reveal. */
function VerifyLine({ cardId }: { cardId: number }) {
  const [v, setV] = useState<Verify | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setV(null); setErr(null);
    api.verify(cardId).then((x) => live && setV(x)).catch((e) => live && setErr(e instanceof Error ? e.message : String(e)));
    return () => { live = false; };
  }, [cardId]);
  if (err) return <p className="verify-line bad">Could not re-check the draw: {err}</p>;
  if (!v) return <p className="verify-line"><span className="spin" />Re-checking the VRF proof from chain data…</p>;
  const ok = v.vrf.proofOk && v.vrf.outputMatchesEvent && v.match;
  return (
    <motion.p className={`verify-line ${ok ? 'ok' : 'bad'}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      {ok ? '✓' : '✗'} VRF proof {v.vrf.proofOk ? 'verifies' : 'fails'} · roll {v.roll.toLocaleString('en-US')} → {v.derived.name} · <a href={`#flip/${cardId}`} onClick={(e) => e.stopPropagation()}>see the math</a>
    </motion.p>
  );
}
