/* Sharing a pull: a 1200x630 meme card (PNG) for X, Farcaster and the Base App, the share page that carries its OG
 * and mini-app embed tags, and the Farcaster / Base App mini-app manifest. Every number on the card is the pull's own
 * on-chain record; nothing is staged.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Hono } from 'hono';
import sharp from 'sharp';
import { RARITY } from '@goral/core';
import { ROOT, network } from './chain.ts';
import { index } from './indexer.ts';
import { packCards } from './reads.ts';
import { basename } from './names.ts';

const ART = resolve(ROOT, 'assets');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const RCOL = ['#a8a29a', '#5fd3a5', '#4aa8ff', '#9b7bff', '#ff5ca8', '#ffb03b', '#ff6a3d', '#ffe27a'];
// Seter night: aubergine-black, porcelain ink, lavender accent (rarity colours stay: they are data)
const BG = '#120f19', CREAM = '#f5f3fa', MUTED = '#aaa5bb', GOLD = '#b9adff';
export const SHARE_STYLES = ['flex', 'meme', 'receipt'] as const;
export type ShareStyle = (typeof SHARE_STYLES)[number];
/** A viewer's own caption: printable characters only, at most 48, never mistaken for chain data (it is drawn as a quote). */
export const cleanCaption = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').replace(/[^\p{L}\p{N}\p{P}\p{Zs}\p{So}]/gu, '').replace(/ +/g, ' ').trim().slice(0, 48);

async function art(rel: string, w: number, h: number) {
  const p = resolve(ART, rel);
  if (!existsSync(p)) return null;
  return sharp(readFileSync(p)).resize(w, h, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
}

/** The meme card for a pack: the best card big, the pack's total against its price, and who pulled it. */
export async function shareCard(packId: number, style: ShareStyle = 'flex', caption = ''): Promise<Buffer> {
  const pc = await packCards(packId);
  if (pc.state !== 2 || !pc.cards.length) throw new Error(`Pack #${packId} has not been opened yet`);
  const ix = await index();
  const to = ix.packs.get(packId)!.to;
  const who = (await basename(to).catch(() => null))?.name ?? `${to.slice(0, 6)}…${to.slice(-4)}`;
  return renderShareCard({ packId, cards: pc.cards, totalUsd: pc.totalUsd ?? 0, priceUsd: pc.priceUsd ?? 1, who, fork: network() === 'fork', requestId: pc.requestId ?? null }, style, caption);
}

export interface ShareData { packId: number; cards: { rarity: number; mult: number; stock: string }[]; totalUsd: number; priceUsd: number; who: string; fork: boolean; requestId?: string | null }

/** Draws the card from a pull's on-chain record (pure: the same data always gives the same PNG). */
export async function renderShareCard(d: ShareData, style: ShareStyle = 'flex', captionIn = ''): Promise<Buffer> {
  const caption = cleanCaption(captionIn);
  if (style === 'meme') return renderMeme(d, caption);
  if (style === 'receipt') return renderReceipt(d, caption);
  const pc = { cards: d.cards };
  const packId = d.packId;
  const who = d.who;
  const best = [...d.cards].sort((a, b) => b.rarity - a.rarity)[0]!;
  const total = d.totalUsd;
  const price = d.priceUsd;
  const ratio = total / price;
  const col = RCOL[best.rarity]!;
  // two short lines that fit left of the card art (x < 760)
  const allCommon = pc.cards.every((c) => c.rarity === 0);
  const [h1, h2] = best.rarity >= 4 ? [`${RARITY[best.rarity]}`, `${best.mult}× ${best.stock}`] : ratio >= 1 ? [`${ratio.toFixed(1)}×`, 'my money back'] : allCommon ? [`${pc.cards.length} Commons.`, 'Brutal.'] : [`A ${RARITY[best.rarity]}`, `${best.mult}× ${best.stock}`];
  const sub = `$${total.toFixed(2)} of real ${best.stock} stock from a $${price.toFixed(2)} pack`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <radialGradient id="spot" cx="78%" cy="42%" r="55%"><stop offset="0" stop-color="${col}" stop-opacity="0.38"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BG}" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="${BG}"/>
  <rect width="1200" height="630" fill="url(#spot)"/>
  <rect y="430" width="1200" height="200" fill="url(#floor)"/>
  <text x="72" y="104" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="26" font-weight="700" letter-spacing="5" fill="${col}">GORAL · PACK #${packId}</text>
  <text x="72" y="196" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="76" font-weight="700" fill="${CREAM}">${esc(h1)}</text>
  <text x="72" y="276" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="76" font-weight="700" fill="${col}">${esc(h2)}</text>
  <text x="72" y="330" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="28" fill="${MUTED}">${esc(sub)}</text>
  ${pc.cards.map((c, i) => `<rect x="${72 + i * 64}" y="364" width="52" height="72" rx="8" fill="${RCOL[c.rarity]}" fill-opacity="${c.rarity === best.rarity ? 1 : 0.35}"/><text x="${98 + i * 64}" y="408" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="${BG}">${c.mult}×</text>`).join('')}
  <text x="72" y="490" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="28" fill="${CREAM}">${caption ? `“${esc(caption)}” · ${esc(who)}` : `pulled by ${esc(who)}`}</text>
  <text x="72" y="560" font-family="Menlo, monospace" font-size="20" fill="#7f7a93">Drawn by Chainlink VRF on Base${d.fork ? ' (mainnet fork)' : ''} · priced by Chainlink · every card backed 1:1</text>
</svg>`;
  const base = sharp(Buffer.from(svg)).png();
  const layers: sharp.OverlayOptions[] = [];
  const frame = await art(`frames/r${best.rarity}.webp`, 300, 420);
  if (frame) layers.push({ input: frame, left: 820, top: 105 });
  const logo = await art(`logos/${best.stock}.png`, 120, 120);
  if (logo) layers.push({ input: await sharp(logo).composite([{ input: Buffer.from('<svg width="120" height="120"><circle cx="60" cy="60" r="60"/></svg>'), blend: 'dest-in' }]).png().toBuffer(), left: 910, top: 250 });
  return layers.length ? sharp(await base.toBuffer()).composite(layers).png().toBuffer() : base.toBuffer();
}


const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif';
async function cardArt(rarity: number, stock: string, w: number) {
  const h = Math.round(w * 1.4), lw = Math.round(w * 0.4);
  const frame = await art(`frames/r${rarity}.webp`, w, h);
  const logo = await art(`logos/${stock}.png`, lw, lw);
  if (!frame) return null;
  const layers: sharp.OverlayOptions[] = [];
  if (logo) layers.push({ input: await sharp(logo).composite([{ input: Buffer.from(`<svg width="${lw}" height="${lw}"><circle cx="${lw / 2}" cy="${lw / 2}" r="${lw / 2}"/></svg>`), blend: 'dest-in' }]).png().toBuffer(), left: Math.round((w - lw) / 2), top: Math.round(h * 0.34) });
  return sharp(frame).composite(layers).png().toBuffer();
}

/** Meme layout: a bold top line (the viewer's caption, or one written from the pull) over the card, the facts below. */
async function renderMeme(d: ShareData, caption: string): Promise<Buffer> {
  const best = [...d.cards].sort((a, b) => b.rarity - a.rarity)[0]!;
  const col = RCOL[best.rarity]!;
  const ratio = d.totalUsd / d.priceUsd;
  const auto = best.rarity >= 5 ? `told my wife it was $${d.priceUsd.toFixed(0)}` : ratio >= 1 ? 'the pack paid for itself' : d.cards.every((c) => c.rarity === 0) ? 'it\'s fine. it\'s a dollar.' : 'one more pack';
  const top = (caption || auto).toUpperCase();
  const size = top.length > 30 ? 48 : top.length > 20 ? 60 : 72;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><radialGradient id="g" cx="50%" cy="62%" r="50%"><stop offset="0" stop-color="${col}" stop-opacity="0.45"/><stop offset="1" stop-color="${BG}" stop-opacity="0"/></radialGradient></defs>
  <rect width="1200" height="630" fill="${BG}"/><rect width="1200" height="630" fill="url(#g)"/>
  <text x="600" y="${70 + size}" text-anchor="middle" font-family="Impact, ${FONT}" font-size="${size}" font-weight="900" fill="${CREAM}" stroke="#000" stroke-width="3" paint-order="stroke">${esc(top)}</text>
  <text x="80" y="420" font-family="${FONT}" font-size="54" font-weight="700" fill="${col}">${esc(RARITY[best.rarity]!)}</text>
  <text x="80" y="480" font-family="${FONT}" font-size="54" font-weight="700" fill="${CREAM}">${best.mult}× ${esc(best.stock)}</text>
  <text x="1120" y="420" text-anchor="end" font-family="${FONT}" font-size="54" font-weight="700" fill="${CREAM}">$${d.totalUsd.toFixed(2)}</text>
  <text x="1120" y="470" text-anchor="end" font-family="${FONT}" font-size="26" fill="${MUTED}">of real stock from $${d.priceUsd.toFixed(2)}</text>
  <text x="80" y="580" font-family="Menlo, monospace" font-size="20" fill="#7f7a93">GORAL · pack #${d.packId} · ${esc(d.who)} · Chainlink VRF on Base${d.fork ? ' (mainnet fork)' : ''}</text>
</svg>`;
  const card = await cardArt(best.rarity, best.stock, 200);
  const base = await sharp(Buffer.from(svg)).png().toBuffer();
  return card ? sharp(base).composite([{ input: card, left: 500, top: 200 }]).png().toBuffer() : base;
}

/** Receipt layout: the pull as a till receipt on cream paper, every line from the chain record. */
async function renderReceipt(d: ShareData, caption: string): Promise<Buffer> {
  const lines = d.cards.map((c, i) => `<text x="380" y="${206 + i * 40}" font-family="Menlo, monospace" font-size="24" fill="#16131e">${i + 1}. ${esc(RARITY[c.rarity]!.toUpperCase())} ${c.mult}× ${esc(c.stock)}</text><rect x="352" y="${188 + i * 40}" width="14" height="14" rx="3" fill="${RCOL[c.rarity]}"/>`).join('');
  const y = 206 + d.cards.length * 40;
  const req = d.requestId ? `${d.requestId.slice(0, 10)}…${d.requestId.slice(-6)}` : '—';
  const teeth = Array.from({ length: 25 }, (_, i) => `${330 + i * 22},612 ${341 + i * 22},622`).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="${BG}"/>
  <g transform="translate(250,0)">
  <polygon points="330,24 870,24 870,612 ${teeth.split(' ').reverse().join(' ')} 330,612" fill="${CREAM}"/>
  <text x="600" y="84" text-anchor="middle" font-family="${FONT}" font-size="40" font-weight="800" fill="#16131e">GORAL</text>
  <text x="600" y="118" text-anchor="middle" font-family="Menlo, monospace" font-size="18" fill="#6a6575">PACK #${d.packId} · ${esc(d.who)}</text>
  <line x1="352" y1="146" x2="848" y2="146" stroke="#16131e" stroke-dasharray="6 6"/>
  ${lines}
  <line x1="352" y1="${y}" x2="848" y2="${y}" stroke="#16131e" stroke-dasharray="6 6"/>
  <text x="380" y="${y + 40}" font-family="Menlo, monospace" font-size="24" fill="#16131e">PAID</text><text x="820" y="${y + 40}" text-anchor="end" font-family="Menlo, monospace" font-size="24" fill="#16131e">$${d.priceUsd.toFixed(2)}</text>
  <text x="380" y="${y + 78}" font-family="Menlo, monospace" font-size="28" font-weight="700" fill="#16131e">GOT</text><text x="820" y="${y + 78}" text-anchor="end" font-family="Menlo, monospace" font-size="28" font-weight="700" fill="${d.totalUsd >= d.priceUsd ? '#2c7a44' : '#c2453b'}">$${d.totalUsd.toFixed(2)}</text>
  <text x="600" y="${y + 122}" text-anchor="middle" font-family="Menlo, monospace" font-size="15" fill="#6a6575">VRF ${req} · ${d.fork ? 'BASE MAINNET FORK' : 'BASE'}</text>
  ${caption ? `<text x="600" y="${y + 160}" text-anchor="middle" font-family="${FONT}" font-size="22" font-style="italic" fill="#16131e">“${esc(caption)}”</text>` : ''}
  </g>
  <text x="72" y="270" font-family="${FONT}" font-size="64" font-weight="700" fill="${GOLD}">${d.totalUsd >= d.priceUsd ? 'Paid' : 'Cost'}</text>
  <text x="72" y="340" font-family="${FONT}" font-size="64" font-weight="700" fill="${CREAM}">${d.totalUsd >= d.priceUsd ? 'for itself.' : 'of fun.'}</text>
  <text x="72" y="396" font-family="${FONT}" font-size="24" fill="${MUTED}">Real stock, drawn by</text>
  <text x="72" y="428" font-family="${FONT}" font-size="24" fill="${MUTED}">Chainlink VRF on Base.</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Routes: the PNG, the share page (OG + Farcaster mini-app embed), and the mini-app manifest. */
export function mountShare(app: Hono, selfUrl: () => string) {
  app.get('/api/share/:file', async (c) => {
    const m = c.req.param('file').match(/^(\d+)\.png$/);
    if (!m) return c.json({ error: 'Use /api/share/<packId>.png' }, 404);
    const style = (SHARE_STYLES as readonly string[]).includes(c.req.query('style') ?? '') ? (c.req.query('style') as ShareStyle) : 'flex';
    const png = await shareCard(Number(m[1]), style, c.req.query('caption'));
    return c.body(new Uint8Array(png), 200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' });
  });
  app.get('/share/:packId{[0-9]+}', async (c) => {
    const id = Number(c.req.param('packId'));
    const pc = await packCards(id);
    if (pc.state === -1) return c.text('Pack not found on this deployment.', 404);
    const best = [...pc.cards].sort((a, b) => b.rarity - a.rarity)[0];
    const title = best ? `${RARITY[best.rarity]} ${best.mult}× ${best.stock} on Goral` : `Goral pack #${id}`;
    const desc = pc.state === 2 ? `$${(pc.totalUsd ?? 0).toFixed(2)} of real stock from a $${(pc.priceUsd ?? 1).toFixed(2)} pack, drawn by Chainlink VRF: verify every card, then rip your own.` : 'Stock packs on Base.';
    const alt = best ? `Goral share card: a ${RARITY[best.rarity]} ${best.mult}× ${best.stock} card from pack #${id}` : `Goral share card for pack #${id}`;
    const u = selfUrl();
    const style = (SHARE_STYLES as readonly string[]).includes(c.req.query('style') ?? '') ? c.req.query('style')! : 'flex';
    const cap = cleanCaption(c.req.query('caption'));
    const img = `${u}/api/share/${id}.png?style=${style}${cap ? `&caption=${encodeURIComponent(cap)}` : ''}`;
    const embed = JSON.stringify({ version: '1', imageUrl: img, button: { title: 'View this pull', action: { type: 'launch_miniapp', name: 'Goral', url: `${u}/#pull/${id}`, splashImageUrl: `${u}/art/brand/icon.png`, splashBackgroundColor: '#120f19' } } });
    return c.html(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${img}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${img}"><meta name="twitter:image:alt" content="${esc(alt)}">
<meta name="fc:miniapp" content='${embed.replace(/'/g, '&#39;')}'><meta name="fc:frame" content='${embed.replace(/'/g, '&#39;')}'>
<meta http-equiv="refresh" content="0; url=${u}/#pull/${id}"></head><body style="background:#120f19;color:#f5f3fa;font-family:sans-serif"><a href="${u}/#pull/${id}">${esc(title)}</a></body></html>`);
  });
  // Farcaster / Base App mini-app manifest. The accountAssociation must be signed by the app owner's Farcaster account.
  app.get('/.well-known/farcaster.json', (c) => {
    const u = selfUrl();
    const assoc = process.env.FARCASTER_ACCOUNT_ASSOCIATION ? JSON.parse(process.env.FARCASTER_ACCOUNT_ASSOCIATION) : null;
    return c.json({
      ...(assoc ? { accountAssociation: assoc } : { accountAssociation: 'Setup required: FARCASTER_ACCOUNT_ASSOCIATION (sign the domain with the owner Farcaster account)' }),
      miniapp: {
        version: '1', name: 'Goral', iconUrl: `${u}/art/brand/icon.png`, homeUrl: `${u}/`, imageUrl: `${u}/art/brand/og.jpg`, buttonTitle: 'Rip a pack',
        splashImageUrl: `${u}/art/brand/icon.png`, splashBackgroundColor: '#120f19', subtitle: 'Stock packs on Base', description: 'Rip a $1 pack; every card holds real tokenized stock. Odds on chain, drawn by Chainlink VRF.',
        primaryCategory: 'finance', tags: ['stocks', 'collectibles', 'base', 'gifts'], requiredChains: ['eip155:8453'],
      },
    });
  });
}
