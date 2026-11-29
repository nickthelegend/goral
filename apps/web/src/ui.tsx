/* Goral web: shared pieces. The card is a graded slab: rarity foil, stock logo, multiplier, the real stock units and
 * their live Chainlink value. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, usd, type PriceHistory } from './api.ts';

/** Goral's mark: a card slab with a horn-curve cut, in cobalt. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <rect x="4" y="2.5" width="22" height="27" rx="5" fill="#2f6bff" />
      <rect x="7.5" y="6" width="15" height="20" rx="3" fill="#0e0d0c" />
      <path d="M11 20.5c0-4.6 3.2-8 7.6-8 1.6 0 2.9.4 3.9 1.1" stroke="#f3f0e9" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <circle cx="18.6" cy="20.2" r="2.1" fill="#ffe27a" />
    </svg>
  );
}

const I = (d: ReactNode) => (p: { className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={p.className} aria-hidden="true">{d}</svg>;
export const Icon = {
  packs: I(<><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M5 7h14" /><path d="M9 12l3 3 3-3" /></>),
  binder: I(<><rect x="3" y="4" width="7" height="9" rx="1.5" /><rect x="14" y="4" width="7" height="9" rx="1.5" /><rect x="3" y="15" width="7" height="5" rx="1.5" /><rect x="14" y="15" width="7" height="5" rx="1.5" /></>),
  gift: I(<><rect x="3" y="9" width="18" height="12" rx="2" /><path d="M3 13h18M12 9v12" /><path d="M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6 0 6-1.5S14 5 12 9z" /></>),
  feed: I(<><path d="M4 12h3l2-6 4 12 2-6h5" /></>),
  agent: I(<><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></>),
  clubs: I(<><circle cx="8" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M2.5 20c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M10.5 20c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" /></>),
  flip: I(<><path d="M4 12a8 8 0 0114-5.3L20 9" /><path d="M20 4v5h-5" /><path d="M20 12a8 8 0 01-14 5.3L4 15" /><path d="M4 20v-5h5" /></>),
  close: I(<path d="M6 6l12 12M18 6L6 18" />),
  back: I(<path d="M15 5l-7 7 7 7" />),
  share: I(<><path d="M12 3v13" /><path d="M7 8l5-5 5 5" /><path d="M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5" /></>),
  lock: I(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>),
};

export const logoSrc = (stock: string) => `/art/logos/${stock}.png`;
export const packSrc = (stock: string) => `/art/packs/${stock.toLowerCase()}.webp`;
export const frameSrc = (r: number) => `/art/frames/r${r}.webp`;

const PACK_NAMES: Record<string, string> = { NVDA: 'NVIDIA', TSLA: 'Tesla', SPCX: 'SpaceX', AAPL: 'Apple' };

/** A sealed pack: the generated blank foil (no text in the art) with the stock's real logo and name laid on top. */
export function PackArt({ stock, className, style, holders }: { stock: string; className?: string; style?: React.CSSProperties; holders?: boolean }) {
  return (
    <div className={`pack-art ${className ?? ''}`} style={style}>
      <img className="foil" src={packSrc(stock)} alt="" draggable={false} />
      <div className="label">
        <span className="badge"><img src={logoSrc(stock)} alt="" /></span>
        <b>{PACK_NAMES[stock] ?? stock}</b>
        <span>{holders ? 'Holders' : 'Foil'} · {stock}c</span>
      </div>
    </div>
  );
}

export interface CardLike { id?: number; stock: string; rarity: number; rarityName: string; mult: number; units?: number; valueUsd?: number | null }

/** The graded slab. Tilts toward the pointer with a holo sheen on Rare and above (off with reduced motion). */
export function CardView({ c, size = 'md', onClick }: { c: CardLike; size?: 'sm' | 'md' | 'lg'; onClick?: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const move = (e: React.PointerEvent) => {
    if (reduced || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    ref.current.style.transform = `perspective(700px) rotateY(${(x - 0.5) * 16}deg) rotateX(${(0.5 - y) * 16}deg)`;
    ref.current.style.setProperty('--hx', `${x * 100}%`);
    ref.current.style.setProperty('--hy', `${y * 100}%`);
  };
  const leave = () => { if (ref.current) ref.current.style.transform = ''; };
  return (
    <button ref={ref} type="button" className={`card r${c.rarity} ${size}`} onClick={onClick} onPointerMove={move} onPointerLeave={leave} aria-label={`${c.stock} ${c.rarityName} ${c.mult}×${c.id ? `, card ${c.id}` : ''}`}>
      <div className="face">
        <img className="frame" src={frameSrc(c.rarity)} alt="" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        <div className="top"><span className="tick">{c.stock}</span><span className="rar">{c.rarityName}</span></div>
        <div className="logo"><img src={logoSrc(c.stock)} alt="" /></div>
        <div className="mult">{c.mult}×</div>
        {c.units != null && <div className="units">{c.units.toFixed(6)} {c.stock}c</div>}
        {c.valueUsd !== undefined && <div className="val">{c.valueUsd == null ? 'no price' : usd(c.valueUsd, 2)}</div>}
      </div>
      <div className="holo" />
    </button>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children && <p>{children}</p>}{action && <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>{action}</div>}</div>;
}

export function ErrorNote({ err }: { err: unknown }) {
  if (!err) return null;
  const m = err instanceof Error ? err.message : String(err);
  return <p className={`note ${/Setup required/i.test(m) ? 'setup' : 'bad'}`} role="alert">{m}</p>;
}

export function Skel({ h = 80, w = '100%' }: { h?: number; w?: number | string }) {
  return <div className="skel" style={{ height: h, width: w }} aria-label="Loading" />;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-bg" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="between"><h3 style={{ fontSize: 22 }}>{title}</h3><button className="btn line sm" onClick={onClose}>Close</button></div>
        {children}
      </div>
    </div>
  );
}

export function Tx({ hash, network, label }: { hash?: string | null; network: string; label?: string }) {
  if (!hash) return null;
  const s = `${hash.slice(0, 10)}…${hash.slice(-6)}`;
  return network === 'mainnet'
    ? <a className="mono link" href={`https://basescan.org/tx/${hash}`} target="_blank" rel="noreferrer">{label ?? s}</a>
    : <span className="mono" title={hash}>{label ?? s} <span className="dim">(fork)</span></span>;
}

/** The stock's real Chainlink rounds as a sparkline. */
export function Spark({ stock, color = '#5a8bff' }: { stock: string; color?: string }) {
  const [h, setH] = useState<PriceHistory | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setH(null); setErr(null);
    api.price(stock).then((x) => live && setH(x)).catch((e) => live && setErr(e instanceof Error ? e.message : String(e)));
    return () => { live = false; };
  }, [stock]);
  if (err) return <p className="fine">Chainlink history unavailable: {err}</p>;
  if (!h) return <div className="skel" style={{ height: 70 }} aria-label="Loading the Chainlink price history" />;
  const pts = h.points;
  if (pts.length < 2) return <p className="fine">Chainlink has one round for this feed so far.</p>;
  const W = 320, H = 52, lo = Math.min(...pts.map((x) => x.p)), hi = Math.max(...pts.map((x) => x.p));
  const t0 = pts[0]!.t, t1 = pts[pts.length - 1]!.t;
  const d = pts.map((x, i) => `${i ? 'L' : 'M'}${(((x.t - t0) / Math.max(1, t1 - t0)) * W).toFixed(1)} ${(H - 4 - ((x.p - lo) / Math.max(1e-9, hi - lo)) * (H - 8)).toFixed(1)}`).join(' ');
  const chg = ((pts[pts.length - 1]!.p - pts[0]!.p) / pts[0]!.p) * 100;
  const day = (t: number) => new Date(t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return (
    <figure className="spark" style={{ margin: 0 }} aria-label={`${stock} price from Chainlink`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={`g${stock}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        <path d={`${d} L${W} ${H} L0 ${H} Z`} fill={`url(#g${stock})`} />
        <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption><span className={chg >= 0 ? 'up' : 'down'}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)}%</span><span>Chainlink · {pts.length} rounds · {day(t0)}–{day(t1)} UTC</span></figcaption>
    </figure>
  );
}

/** Polls a loader every `ms`, keeping the last good value; errors are shown, never hidden behind stale data forever. */
export function useLive<T>(load: () => Promise<T>, deps: unknown[], ms = 8000) {
  const [v, setV] = useState<T | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const go = () => load().then((x) => { if (live) { setV(x); setErr(null); } }).catch((e) => live && setErr(e));
    go();
    const t = ms ? setInterval(go, ms) : null;
    return () => { live = false; if (t) clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { v, err, reload: () => setTick((x) => x + 1) };
}
