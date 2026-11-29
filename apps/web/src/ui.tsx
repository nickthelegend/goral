/* Goral web: the card, the pack, sprite animations and small pieces. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { RARITY_COLORS, usd } from './api.ts';

/** Shows an image if the file exists, else nothing (the CSS look underneath stays). */
export function Art({ src, className, alt = '' }: { src: string; className?: string; alt?: string }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return <img src={src} className={className} alt={alt} onError={() => setOk(false)} draggable={false} />;
}

export function useArt(src: string) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const i = new Image();
    i.onload = () => setOk(true);
    i.onerror = () => setOk(false);
    i.src = src;
  }, [src]);
  return ok;
}

export interface CardFace { stock: string; rarity: number; rarityName: string; mult: number; valueUsd?: number; units?: number; id?: number }

export function CardView({ c, size = 'md', flipped = true, onClick, glow = true }: { c: CardFace; size?: 'sm' | 'md' | 'lg'; flipped?: boolean; onClick?: () => void; glow?: boolean }) {
  const color = RARITY_COLORS[c.rarity] ?? '#fff';
  const frame = useArt(`/art/frames/r${c.rarity}.webp`);
  return (
    <button type="button" className={`card card-${size} r${c.rarity} ${flipped ? 'is-up' : 'is-down'} ${glow ? 'glow' : ''}`} style={{ '--rc': color } as CSSProperties} onClick={onClick} aria-label={`${c.stock} ${c.rarityName} ${c.mult}x`}>
      <span className="card-inner">
        <span className="card-back">
          <span className="back-mark">G</span>
        </span>
        <span className={`card-front ${frame ? 'framed' : ''}`}>
          {frame && <span className="window" />}
          <span className="holo" />
          {frame && <img className="frame" src={`/art/frames/r${c.rarity}.webp`} alt="" draggable={false} />}
          <span className="card-top">
            <span className="tick">{c.stock}</span>
            <span className="rpill">{c.rarityName}</span>
          </span>
          <span className="logo-orb">
            <img src={`/art/logos/${c.stock}.png`} alt="" draggable={false} />
          </span>
          <span className="card-bot">
            <span className="mult">{formatMult(c.mult)}×</span>
            {c.units != null && <span className="units">{c.units.toFixed(c.units < 0.01 ? 6 : 4)} {c.stock}c</span>}
          </span>
          {c.valueUsd != null && <span className="plate">{usd(c.valueUsd, 2)}</span>}
          {c.id != null && <span className="cid">#{c.id}</span>}
        </span>
      </span>
    </button>
  );
}

export const formatMult = (m: number) => (m >= 10 ? m.toLocaleString('en-US') : m.toString());

export function PackView({ stock, name, color, tilt = 0, className = '' }: { stock: string; name: string; color: string; tilt?: number; className?: string }) {
  const art = useArt(`/art/packs/${stock.toLowerCase()}.webp`);
  return (
    <div className={`pack ${art ? 'has-art' : 'css-foil'} ${className}`} style={{ '--pc': color, '--tilt': `${tilt}deg` } as CSSProperties}>
      {art ? (
        <img src={`/art/packs/${stock.toLowerCase()}.webp`} alt={`${name} pack`} draggable={false} />
      ) : (
        <>
          <span className="foil" />
          <span className="crimp top" />
          <span className="crimp bot" />
          <span className="pack-logo"><img src={`/art/logos/${stock}.png`} alt="" draggable={false} /></span>
          <span className="pack-name">{name}</span>
        </>
      )}
      <span className="sheen" style={art ? ({ WebkitMaskImage: `url(/art/packs/${stock.toLowerCase()}.webp)`, maskImage: `url(/art/packs/${stock.toLowerCase()}.webp)`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' } as CSSProperties) : undefined} />
    </div>
  );
}

/** Plays a 4x2 sprite sheet once (8 frames). Falls back to a CSS burst when the sheet is missing. */
export function Sprite({ sheet, ms = 640, className = '', onDone }: { sheet: 'tear' | 'burst' | 'grail'; ms?: number; className?: string; onDone?: () => void }) {
  const ok = useArt(`/art/sprites/${sheet}.webp`);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onDone?.();
      return;
    }
    let f = 0;
    const t = setInterval(() => {
      f++;
      if (f >= 8) {
        clearInterval(t);
        onDone?.();
      } else setFrame(f);
    }, ms / 8);
    return () => clearInterval(t);
  }, [sheet]);
  if (ok === false) return <span className={`sprite css-burst ${sheet} ${className}`} />;
  if (!ok) return null;
  const col = frame % 4;
  const row = Math.floor(frame / 4);
  return <span className={`sprite ${sheet} ${className}`} style={{ backgroundImage: `url(/art/sprites/${sheet}.webp)`, backgroundPosition: `${(col / 3) * 100}% ${row * 100}%` }} />;
}

export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);
  if (!open) return null;
  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <Art src="/art/mascot/goral.webp" className="empty-art" />
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function ErrorNote({ e }: { e: unknown }) {
  const m = e instanceof Error ? e.message : String(e);
  const setup = /setup required/i.test(m);
  return <div className={`note ${setup ? 'setup' : 'err'}`} role="alert">{setup ? '⚙︎ ' : '⚠︎ '}{m}</div>;
}

export function Tx({ hash, network }: { hash?: string | null; network: string }) {
  if (!hash) return null;
  const s = `${hash.slice(0, 10)}…${hash.slice(-6)}`;
  return network === 'mainnet' ? <a className="mono tx" href={`https://basescan.org/tx/${hash}`} target="_blank" rel="noreferrer">{s} ↗</a> : <span className="mono tx" title={hash}>{s} <em>(fork)</em></span>;
}
