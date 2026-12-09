/* Goral web: shared pieces. The card is a graded slab: rarity foil, stock logo, multiplier, the real stock units and
 * their live Chainlink value. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RARITY_COLORS, api, plural, usd, type PriceHistory } from './api.ts';

/** Goral's mark until Nick picks a mascot: gimel (ג, the first letter of גורל) on a lavender crystal tile. */
export function Logo({ size = 30 }: { size?: number }) {
  return <span className="mark" style={{ width: size, height: size, fontSize: size * 0.62 }} aria-hidden="true">ג</span>;
}

export function Wordmark() {
  return <span className="wordmark"><Logo size={32} /><span className="wm">goral<i>.</i></span></span>;
}

/** One of Goral's glossy 3D objects (assets/3d), at a fixed box so nothing shifts; bobs gently unless reduced motion. */
export function Obj({ name, size, className, bob = true }: { name: string; size?: number; className?: string; bob?: boolean }) {
  return <img className={`obj ${bob ? 'obj-bob' : ''} ${className ?? ''}`} src={`/art/3d/goral-3d-${name}.webp`} alt="" width={size} height={size} loading="lazy" draggable={false} style={size ? { width: size, height: size } : undefined} />;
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

/** A static thumbnail of a card for lists: the real rarity frame, the stock's logo, the multiplier, lit in its rarity's
 * colour. Decorative (the row beside it says the same in words). */
export function MiniCard({ stock, rarity, mult }: { stock: string; rarity: number; mult: number }) {
  return (
    <span className={`mini-card r${rarity}`} style={{ ['--c' as string]: RARITY_COLORS[rarity] }} aria-hidden="true">
      <img className="frame" src={frameSrc(rarity)} alt="" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
      <span className="mlogo"><img src={logoSrc(stock)} alt="" loading="lazy" /></span>
      <b>{mult}×</b>
    </span>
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
  // the live Chainlink tick: when the value moves, flash up (gain) or down (loss) for a beat
  const prev = useRef(c.valueUsd);
  const [tick, setTick] = useState<{ dir: 'up' | 'down'; pct: number; k: number } | null>(null);
  useEffect(() => {
    const a = prev.current, b = c.valueUsd;
    prev.current = b;
    if (a == null || b == null || a === b) return;
    setTick({ dir: b > a ? 'up' : 'down', pct: ((b - a) / a) * 100, k: Date.now() });
    const t = setTimeout(() => setTick(null), 2400);
    return () => clearTimeout(t);
  }, [c.valueUsd]);
  return (
    <button ref={ref} type="button" className={`card r${c.rarity} ${size}`} onClick={onClick} onPointerMove={move} onPointerLeave={leave} aria-label={`${c.stock} ${c.rarityName} ${c.mult}×${c.id ? `, card ${c.id}` : ''}`}>
      <div className="face">
        <img className="frame" src={frameSrc(c.rarity)} alt="" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        <div className="top"><span className="tick">{c.stock}</span><span className="rar">{c.rarityName}</span></div>
        <div className="logo"><img src={logoSrc(c.stock)} alt="" /></div>
        <div className="mult">{c.mult}×</div>
        {c.units != null && <div className="units">{c.units.toFixed(6)} {c.stock}c</div>}
        {c.valueUsd !== undefined && <div className={`val ${tick ? `tick-${tick.dir}` : ''}`} key={tick?.k}>{c.valueUsd == null ? 'no price' : <><i className="live-dot" aria-hidden="true" />{usd(c.valueUsd, 2)}{tick && <em>{tick.dir === 'up' ? '▲' : '▼'}{Math.abs(tick.pct).toFixed(2)}%</em>}</>}</div>}
      </div>
      <div className="holo" />
    </button>
  );
}

export function Empty({ title, children, action, art = 'pack' }: { title: string; children?: ReactNode; action?: ReactNode; art?: string | null }) {
  return <div className="empty">{art && <Obj name={art} size={88} className="empty-obj" />}<h3>{title}</h3>{children && <p>{children}</p>}{action && <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>{action}</div>}</div>;
}

/** Goral's own custom errors (from the contracts' ABIs), in words a collector can act on. */
const REVERTS: Record<string, string> = {
  SoldOut: "Sold out for now: the vault can't cover five Grails for this pack. It reopens when it's restocked.",
  StalePrice: "The Chainlink price is too old (the market has been closed a while), so sales pause instead of guessing.",
  SeriesPaused: 'This pack series is paused.',
  BadSeries: "That pack series doesn't exist on this deployment.",
  Locked: "It's still sealed: it opens at the time its giver chose.",
  NotEligible: 'This pack is for holders: hold a card of that stock first.',
  Ineligible: "This wallet isn't eligible for that.",
  NotHolder: "That card isn't in this wallet.",
  NotHolding: "This wallet doesn't hold the card that's needed.",
  StillHolds: 'That member still holds the stock, so they keep their place.',
  NotRecipient: 'Only the person it was sent to can open it.',
  BadState: 'That already happened: it was opened, refunded or claimed.',
  NotStuck: "The draw isn't stuck yet; give Chainlink VRF a little longer.",
  SlippageExceeded: 'The price moved below your minimum, so nothing was sold. Get a fresh quote and try again.',
  BadRouter: "That swap route isn't allowed.",
  CardUsedInSet: 'That card already claimed a set bonus.',
  BadSet: "Those cards don't complete that set.",
  InvalidListing: "That listing is gone: it sold or was cancelled.",
  Soulbound: "Badges stay with the wallet that earned them; they can't be sent.",
  Full: 'That circle is full.',
  Closed: "Joining has closed.",
  AlreadyMember: "You're already in.",
  NotMember: "You're not a member.",
  BadEmoji: "That reaction isn't one of the six.",
  BadName: 'Pick a name between 1 and 40 characters.',
};

/** A wallet or contract error as one plain sentence, keeping the original text for anyone who wants it. */
export function friendlyError(err: unknown): { text: string; raw: string | null } {
  const raw = err instanceof Error ? ((err as { shortMessage?: string }).shortMessage ? `${(err as { shortMessage?: string }).shortMessage}\n\n${err.message}` : err.message) : String(err);
  if (/user (rejected|denied)|rejected the request|request rejected/i.test(raw)) return { text: 'You cancelled it in your wallet. Nothing was sent.', raw: null };
  if (/insufficient funds|exceeds balance|ERC20InsufficientBalance|transfer amount exceeds/i.test(raw)) return { text: 'Not enough USDC or ETH in this wallet for that.', raw };
  const name = Object.keys(REVERTS).find((k) => new RegExp(`\\b${k}\\b`).test(raw));
  if (name) return { text: REVERTS[name]!, raw };
  // a short message is already readable; a long one shows its first line and keeps the rest
  return raw.length <= 220 ? { text: raw, raw: null } : { text: (err as { shortMessage?: string }).shortMessage ?? raw.split('\n')[0]!.slice(0, 220), raw };
}

export function ErrorNote({ err }: { err: unknown }) {
  if (!err) return null;
  const { text, raw } = friendlyError(err);
  return (
    <div className={`note ${/Setup required/i.test(text) ? 'setup' : 'bad'}`} role="alert">
      <p style={{ margin: 0 }}>{text}</p>
      {raw && raw !== text ? <details className="err-raw"><summary>Details</summary><pre>{raw.slice(0, 2000)}</pre></details> : null}
    </div>
  );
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
export function Spark({ stock, color = '#b9adff' }: { stock: string; color?: string }) {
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
      <figcaption><span className={chg >= 0 ? 'up' : 'down'}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)}%</span><span>Chainlink · {plural(pts.length, 'round')} · {day(t0)}–{day(t1)} UTC</span></figcaption>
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

/** Slide-to-confirm for money-moving actions (sell): drag the knob to the end, or focus it and press Enter. */
export function SlideConfirm({ label, busy, disabled, onConfirm }: { label: ReactNode; busy?: boolean; disabled?: boolean; onConfirm: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);
  const [drag, setDrag] = useState(false);
  useEffect(() => { if (!busy) setT(0); }, [busy]);
  const pos = (x: number) => { const b = track.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - b.left - 26) / (b.width - 52))); };
  const down = (e: React.PointerEvent) => {
    if (disabled || busy) return;
    setDrag(true);
    const mv = (ev: PointerEvent) => setT(pos(ev.clientX));
    const up = (ev: PointerEvent) => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); setDrag(false);
      if (pos(ev.clientX) > 0.9) { setT(1); onConfirm(); } else setT(0);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
    e.preventDefault();
  };
  const w = track.current ? track.current.clientWidth - 52 : 0;
  return (
    <div ref={track} className={`slide-confirm ${disabled ? 'off' : ''} ${busy ? 'busy' : ''}`}>
      <span className="slide-fill" style={{ width: `calc(${t * 100}% - ${t * 52}px + 52px)`, transition: drag ? 'none' : undefined }} />
      <span className="slide-label">{busy ? <><span className="spin" />Selling on Base…</> : <span className="slide-text">{label}</span>}</span>
      <button type="button" className="slide-knob" disabled={disabled || busy} aria-label="Slide to sell" onPointerDown={down}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setT(1); onConfirm(); } }}
        style={{ transform: `translateX(${t * w}px)`, transition: drag ? 'none' : undefined }}>→</button>
    </div>
  );
}
