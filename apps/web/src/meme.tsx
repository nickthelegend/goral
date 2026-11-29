/* Goral web: the meme card generator. Pick a layout, add your own line, and the server draws the 1200x630 card from
 * the pull's on-chain record (the same PNG the share page's OG and Farcaster embed use). Post to X, cast it, or save it.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sheet } from './ui.tsx';
import { share, shareQuery } from './share.ts';

const STYLES = [['flex', 'Flex'], ['meme', 'Meme'], ['receipt', 'Receipt']] as const;

export function MemeSheet({ packId, text, onClose }: { packId: number; text: string; onClose: () => void }) {
  const [style, setStyle] = useState<string>('flex');
  const [caption, setCaption] = useState('');
  const [q, setQ] = useState(shareQuery('flex', ''));
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);
  // redraw after typing settles
  useEffect(() => { const t = setTimeout(() => setQ(shareQuery(style, caption)), 450); return () => clearTimeout(t); }, [style, caption]);
  useEffect(() => setLoaded(false), [q]);
  const src = `/api/share/${packId}.png?${q}`;
  const link = `${location.origin}/share/${packId}?${q}`;
  return (
    <Sheet title="Make a meme card" onClose={onClose}>
      <div className="meme-preview">
        <AnimatePresence mode="popLayout">
          <motion.img key={src} src={src} alt={`Share card for pack ${packId}`} width={1200} height={630} onLoad={() => setLoaded(true)}
            initial={{ opacity: 0, scale: 0.97, rotate: -1 }} animate={{ opacity: loaded ? 1 : 0.4, scale: 1, rotate: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} />
        </AnimatePresence>
        {!loaded && <span className="meme-drawing"><span className="spin" />Drawing from the chain record…</span>}
      </div>
      <div className="seg" role="tablist" aria-label="Layout" style={{ marginTop: 14 }}>
        {STYLES.map(([k, l]) => <button key={k} role="tab" aria-selected={style === k} className={style === k ? 'on' : ''} onClick={() => setStyle(k)}>{l}</button>)}
      </div>
      <div className="field" style={{ marginTop: 14 }}>
        <label htmlFor="cap">Your line (optional, 48 characters)</label>
        <input id="cap" className="input" maxLength={48} placeholder={style === 'meme' ? 'told my wife it was $1' : 'gm from the trenches'} value={caption} onChange={(e) => setCaption(e.target.value)} />
        <span className="fine">The numbers on the card come from the pack's on-chain record; only this line is yours.</span>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn accent" onClick={() => void share(packId, text, style, caption)}>Post it</button>
        <a className="btn line" href={`https://warpcast.com/~/compose?text=${encodeURIComponent(`${text} on Goral`)}&embeds[]=${encodeURIComponent(link)}`} target="_blank" rel="noreferrer">Cast</a>
        <a className="btn line" href={src} download={`goral-pack-${packId}.png`}>Save PNG</a>
        <button className="btn line" onClick={() => { void navigator.clipboard?.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }); }}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
    </Sheet>
  );
}
