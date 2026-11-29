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
const RCOL = ['#a8a29a', '#5fd3a5', '#4aa8ff', '#9b7bff', '#ff5ca8', '#ffb547', '#ff6a3d', '#ffe27a'];

async function art(rel: string, w: number, h: number) {
  const p = resolve(ART, rel);
  if (!existsSync(p)) return null;
  return sharp(readFileSync(p)).resize(w, h, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
}

/** The meme card for a pack: the best card big, the pack's total against its price, and who pulled it. */
export async function shareCard(packId: number): Promise<Buffer> {
  const pc = await packCards(packId);
  if (pc.state !== 2 || !pc.cards.length) throw new Error(`Pack #${packId} has not been opened yet`);
  const ix = await index();
  const to = ix.packs.get(packId)!.to;
  const who = (await basename(to).catch(() => null))?.name ?? `${to.slice(0, 6)}…${to.slice(-4)}`;
  return renderShareCard({ packId, cards: pc.cards, totalUsd: pc.totalUsd ?? 0, priceUsd: pc.priceUsd ?? 1, who, fork: network() === 'fork' });
}

export interface ShareData { packId: number; cards: { rarity: number; mult: number; stock: string }[]; totalUsd: number; priceUsd: number; who: string; fork: boolean }

/** Draws the card from a pull's on-chain record (pure: the same data always gives the same PNG). */
export async function renderShareCard(d: ShareData): Promise<Buffer> {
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
    <radialGradient id="spot" cx="78%" cy="42%" r="55%"><stop offset="0" stop-color="${col}" stop-opacity="0.38"/><stop offset="1" stop-color="#0e0d0c" stop-opacity="0"/></radialGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e0d0c" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#0e0d0c"/>
  <rect width="1200" height="630" fill="url(#spot)"/>
  <rect y="430" width="1200" height="200" fill="url(#floor)"/>
  <text x="72" y="104" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="26" font-weight="700" letter-spacing="5" fill="${col}">GORAL · PACK #${packId}</text>
  <text x="72" y="196" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="76" font-weight="700" fill="#f3f0e9">${esc(h1)}</text>
  <text x="72" y="276" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="76" font-weight="700" fill="${col}">${esc(h2)}</text>
  <text x="72" y="330" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="28" fill="#a69f94">${esc(sub)}</text>
  ${pc.cards.map((c, i) => `<rect x="${72 + i * 64}" y="364" width="52" height="72" rx="8" fill="${RCOL[c.rarity]}" fill-opacity="${c.rarity === best.rarity ? 1 : 0.35}"/><text x="${98 + i * 64}" y="408" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="#0e0d0c">${c.mult}×</text>`).join('')}
  <text x="72" y="490" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="28" fill="#f3f0e9">pulled by ${esc(who)}</text>
  <text x="72" y="560" font-family="Menlo, monospace" font-size="20" fill="#8b847a">Drawn by Chainlink VRF on Base${d.fork ? ' (mainnet fork)' : ''} · priced by Chainlink · every card backed 1:1</text>
</svg>`;
  const base = sharp(Buffer.from(svg)).png();
  const layers: sharp.OverlayOptions[] = [];
  const frame = await art(`frames/r${best.rarity}.webp`, 300, 420);
  if (frame) layers.push({ input: frame, left: 820, top: 105 });
  const logo = await art(`logos/${best.stock}.png`, 120, 120);
  if (logo) layers.push({ input: await sharp(logo).composite([{ input: Buffer.from('<svg width="120" height="120"><circle cx="60" cy="60" r="60"/></svg>'), blend: 'dest-in' }]).png().toBuffer(), left: 910, top: 250 });
  return layers.length ? sharp(await base.toBuffer()).composite(layers).png().toBuffer() : base.toBuffer();
}

/** Routes: the PNG, the share page (OG + Farcaster mini-app embed), and the mini-app manifest. */
export function mountShare(app: Hono, selfUrl: () => string) {
  app.get('/api/share/:file', async (c) => {
    const m = c.req.param('file').match(/^(\d+)\.png$/);
    if (!m) return c.json({ error: 'Use /api/share/<packId>.png' }, 404);
    const png = await shareCard(Number(m[1]));
    return c.body(new Uint8Array(png), 200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' });
  });
  app.get('/share/:packId{[0-9]+}', async (c) => {
    const id = Number(c.req.param('packId'));
    const pc = await packCards(id);
    const best = [...pc.cards].sort((a, b) => b.rarity - a.rarity)[0];
    const title = best ? `${RARITY[best.rarity]} ${best.mult}× ${best.stock} on Goral` : `Goral pack #${id}`;
    const desc = pc.state === 2 ? `$${(pc.totalUsd ?? 0).toFixed(2)} of real stock from a $${(pc.priceUsd ?? 1).toFixed(2)} pack. Rip your own.` : 'Stock packs on Base.';
    const u = selfUrl();
    const img = `${u}/api/share/${id}.png`;
    const embed = JSON.stringify({ version: '1', imageUrl: img, button: { title: 'Rip a pack', action: { type: 'launch_miniapp', name: 'Goral', url: `${u}/#feed`, splashImageUrl: `${u}/art/brand/icon.png`, splashBackgroundColor: '#0e0d0c' } } });
    return c.html(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${img}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}">
<meta name="fc:miniapp" content='${embed.replace(/'/g, '&#39;')}'><meta name="fc:frame" content='${embed.replace(/'/g, '&#39;')}'>
<meta http-equiv="refresh" content="0; url=${u}/#pull/${id}"></head><body style="background:#0e0d0c;color:#f3f0e9;font-family:sans-serif"><a href="${u}/#pull/${id}">${esc(title)}</a></body></html>`);
  });
  // Farcaster / Base App mini-app manifest. The accountAssociation must be signed by the app owner's Farcaster account.
  app.get('/.well-known/farcaster.json', (c) => {
    const u = selfUrl();
    const assoc = process.env.FARCASTER_ACCOUNT_ASSOCIATION ? JSON.parse(process.env.FARCASTER_ACCOUNT_ASSOCIATION) : null;
    return c.json({
      ...(assoc ? { accountAssociation: assoc } : { accountAssociation: 'Setup required: FARCASTER_ACCOUNT_ASSOCIATION (sign the domain with the owner Farcaster account)' }),
      miniapp: {
        version: '1', name: 'Goral', iconUrl: `${u}/art/brand/icon.png`, homeUrl: `${u}/`, imageUrl: `${u}/art/brand/og.jpg`, buttonTitle: 'Rip a pack',
        splashImageUrl: `${u}/art/brand/icon.png`, splashBackgroundColor: '#0e0d0c', subtitle: 'Stock packs on Base', description: 'Rip a $1 pack; every card holds real tokenized stock. Odds on chain, drawn by Chainlink VRF.',
        primaryCategory: 'finance', tags: ['stocks', 'collectibles', 'base', 'gifts'], requiredChains: ['eip155:8453'],
      },
    });
  });
}
