/* Goral web: ripping a pack. Drag across the tear strip = the buy. The wallet pays USDC (and the Entropy fee),
 * Pyth Entropy draws on chain, then the cards come out one at a time.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState } from 'react';
import { encodeFunctionData, erc20Abi, getAddress, keccak256, toHex, type Address, type Hex } from 'viem';
import { goralAbi, withSuffix } from '@goral/core';
import { ATTEST, api, chance, usd, type Pack, type PackCards } from './api.ts';
import { forkClient, mainnetClient, packIdFrom, type Wallet } from './wallet.ts';
import { CardView, ErrorNote, PackView, Sprite, Tx } from './ui.tsx';

type Phase = 'ready' | 'signing' | 'drawing' | 'torn' | 'reveal' | 'done' | 'error';

export function Rip({ pack, wallet, network, onClose, onBinder, needAttest }: { pack: Pack; wallet: Wallet | null; network: string; onClose: () => void; onBinder: () => void; needAttest: () => Promise<boolean> }) {
  const [phase, setPhase] = useState<Phase>('ready');
  const [step, setStep] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [result, setResult] = useState<PackCards | null>(null);
  const [shown, setShown] = useState(0);
  const [tear, setTear] = useState(0);
  const [buyTx, setBuyTx] = useState<string | null>(null);
  const [burst, setBurst] = useState<null | 'burst' | 'grail'>(null);
  const drag = useRef<{ x0: number; w: number } | null>(null);
  const busy = useRef(false);

  async function buy() {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!wallet) throw new Error('Connect a wallet first');
      if (!(await needAttest())) throw new Error('You need to confirm before ripping');
      setPhase('signing');
      setStep('Checking where you are…');
      const chk = await api.ripCheck(ATTEST);
      const goral = getAddress(chk.goral);
      const usdc = getAddress(chk.usdc);
      const pub = network === 'fork' ? forkClient() : mainnetClient();
      const price = BigInt(Math.round(pack.priceUsd * 1e6));
      const [allow, bal, eth] = await Promise.all([
        pub.readContract({ address: usdc, abi: erc20Abi, functionName: 'allowance', args: [wallet.address, goral] }),
        pub.readContract({ address: usdc, abi: erc20Abi, functionName: 'balanceOf', args: [wallet.address] }),
        pub.getBalance({ address: wallet.address }),
      ]);
      if (bal < price) throw new Error(`You need ${usd(pack.priceUsd)} USDC on Base; this wallet has ${usd(Number(bal) / 1e6)}.`);
      const fee = BigInt(pack.entropyFeeWei);
      const calls: { to: Address; data: Hex; value?: bigint }[] = [];
      if (allow < price) calls.push({ to: usdc, data: withSuffix(encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [goral, price] }), chk.builderCode) });
      const seed = keccak256(toHex(`${wallet.address}-${Date.now()}-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`));
      // pays its own Entropy fee when it has ETH; otherwise Goral's sponsor fund pays it (msg.value 0)
      const value = eth > fee * 3n + 10n ** 13n ? fee : 0n;
      calls.push({ to: goral, data: withSuffix(encodeFunctionData({ abi: goralAbi, functionName: 'buyPack', args: [pack.id, wallet.address, seed] }), chk.builderCode), value });
      setStep(calls.length > 1 ? 'Approve exactly one pack of USDC, then buy' : 'Buying the pack');
      const receipts = await wallet.send(calls, (i) => setStep(calls.length > 1 ? (i === 0 ? `Approving ${usd(pack.priceUsd)} USDC (exact)…` : 'Buying the pack…') : 'Buying the pack…'));
      const packId = packIdFrom(receipts);
      if (!packId) throw new Error('The buy went through but no PackBought event was found');
      setBuyTx(receipts[receipts.length - 1]!.transactionHash);
      setPhase('drawing');
      setStep('Pyth Entropy is drawing your cards on chain…');
      for (let i = 0; i < 120; i++) {
        const r = await api.packCards(packId);
        if (r.state === 2 && r.cards.length) {
          setResult(r);
          setTear(1);
          setPhase('torn');
          return;
        }
        if (i === 0) setStep(`Pyth Entropy request #${r.seq}: waiting for the reveal…`);
        await new Promise((res) => setTimeout(res, 1200));
      }
      throw new Error('Pyth Entropy has not revealed yet. Your cards will appear in the binder once it does (or the pack can be refunded after 24 h).');
    } catch (e) {
      setErr(e);
      setPhase('error');
    } finally {
      busy.current = false;
    }
  }

  // drag across the tear strip
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'ready') return;
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { x0: r.left, w: r.width };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current || phase !== 'ready') return;
    setTear(Math.max(0, Math.min(1, (e.clientX - drag.current.x0) / drag.current.w)));
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const t = Math.max(tear, (e.clientX - drag.current.x0) / drag.current.w);
    drag.current = null;
    if (t > 0.72) {
      setTear(0.85);
      void buy();
    } else setTear(0);
  };

  useEffect(() => {
    if (phase === 'torn') {
      const t = setTimeout(() => setPhase('reveal'), 900);
      return () => clearTimeout(t);
    }
  }, [phase]);

  const cards = result?.cards ?? [];
  const current = cards[shown];
  const next = () => {
    if (shown + 1 >= cards.length) setPhase('done');
    else setShown(shown + 1);
  };
  useEffect(() => {
    if (phase !== 'reveal' || !current) return;
    setBurst(current.rarity >= 7 ? 'grail' : current.rarity >= 4 ? 'burst' : null);
  }, [shown, phase]);

  return (
    <div className="rip" role="dialog" aria-modal="true" aria-label={`Rip ${pack.name}`}>
      <div className="rip-aurora" style={{ ['--pc' as string]: pack.stock.color }} />
      <header className="rip-head">
        <button className="icon-btn" onClick={onClose} aria-label="Close">←</button>
        <div className="rip-title">
          <span className="eyebrow">{pack.stock.name} · {pack.cards} cards · {usd(pack.priceUsd)}</span>
          <strong>{phase === 'done' ? 'Pack total' : phase === 'reveal' ? `${shown + 1} of ${cards.length}` : pack.name}</strong>
        </div>
        <span className={`netpill ${network}`}>{network === 'fork' ? 'Base fork' : 'Base'}</span>
      </header>

      {(phase === 'ready' || phase === 'signing' || phase === 'drawing' || phase === 'torn' || phase === 'error') && (
        <div className="rip-stage">
          <div className={`rip-pack ${phase} `} style={{ ['--tear' as string]: tear }}>
            <PackView stock={pack.stock.key} name={pack.name} color={pack.stock.color} />
            <div className="tear-strip" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} role="slider" aria-label="Drag to tear the pack open" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(tear * 100)} tabIndex={0} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && phase === 'ready') { setTear(0.85); void buy(); } }}>
              <span className="tear-fill" />
              <span className="tear-grip">⟶</span>
            </div>
            {phase === 'torn' && <Sprite sheet="tear" className="over" />}
          </div>
          <div className="rip-copy">
            {phase === 'ready' && (<><h2>Tear it open.</h2><p>The tear is the buy: {usd(pack.priceUsd)} USDC from your wallet, then Pyth Entropy draws each card on Base. Drag along the top strip.</p></>)}
            {(phase === 'signing' || phase === 'drawing') && (<><h2 className="pulse">{phase === 'signing' ? 'Confirm in your wallet' : 'Drawing…'}</h2><p>{step}</p>{buyTx && <p className="small">Bought in <Tx hash={buyTx} network={network} /></p>}</>)}
            {phase === 'error' && (<><ErrorNote e={err} /><button className="btn ghost" onClick={() => { setErr(null); setTear(0); setPhase('ready'); }}>Try again</button></>)}
          </div>
        </div>
      )}

      {phase === 'reveal' && current && (
        <div className="reveal" onClick={next}>
          <div className="reveal-card" key={current.id}>
            {burst && <Sprite sheet={burst} ms={burst === 'grail' ? 1100 : 700} className="behind" key={`b${current.id}`} />}
            <CardView c={{ stock: current.stock, rarity: current.rarity, rarityName: current.rarityName, mult: current.mult, valueUsd: current.valueUsd, units: current.units, id: current.id }} size="lg" />
          </div>
          <div className="reveal-meta">
            <span className="eyebrow">A real pull · {chance(pack.rarities[current.rarity]!.oneIn, pack.rarities[current.rarity]!.weight)}</span>
            <h2 className={`rname r${current.rarity}`}>{current.rarityName} {current.mult}×</h2>
            <p>{current.units.toFixed(6)} {current.stock}c in this card, about {usd(current.valueUsd)} at the Chainlink price.</p>
            <div className="row gap">
              <button className="btn" onClick={(e) => { e.stopPropagation(); next(); }}>{shown + 1 < cards.length ? 'Next card' : 'See the pack total'}</button>
              {shown + 1 < cards.length && <button className="btn ghost" onClick={(e) => { e.stopPropagation(); setPhase('done'); }}>Skip</button>}
            </div>
          </div>
        </div>
      )}

      {phase === 'done' && result && (
        <div className="summary">
          <div className="sum-total">
            <span className="eyebrow">Pack total</span>
            <strong className={result.totalUsd! >= result.priceUsd! ? 'up' : ''}>{usd(result.totalUsd ?? 0)}</strong>
            <span>from {usd(result.priceUsd ?? pack.priceUsd)} · held as real {pack.stock.symbol} in your cards</span>
          </div>
          <div className="sum-cards">
            {result.cards.map((c) => (
              <CardView key={c.id} c={{ stock: c.stock, rarity: c.rarity, rarityName: c.rarityName, mult: c.mult, valueUsd: c.valueUsd, id: c.id }} size="sm" />
            ))}
          </div>
          <p className="small">Entropy #{result.seq} · opened in <Tx hash={result.openTx} network={network} /> · every card can be re-derived on the Flip tab.</p>
          <div className="row gap">
            <button className="btn" onClick={() => { setResult(null); setShown(0); setTear(0); setBuyTx(null); setPhase('ready'); }}>Rip another</button>
            <button className="btn ghost" onClick={onBinder}>Open binder</button>
          </div>
        </div>
      )}
    </div>
  );
}
