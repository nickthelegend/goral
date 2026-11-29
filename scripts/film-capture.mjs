// Film footage v4 (the v2 app): records the real app on the fork with Chrome's screencast at device pixels (phone
// 375 CSS px at 2x = 750x1624 frames; desktop 1440 at 4/3 = 1920x1200), launched with --force-device-scale-factor
// because the screencast ignores the context's deviceScaleFactor. A white ring marks each tap (a capture overlay).
//
// Nothing is staged. The first NVIDIA pack is shown whatever it draws. More NVIDIA packs are then ripped at normal speed
// until one holds a Super Rare (5x) or better, at most MAX_EXTRA; packs with a Rare or better are stepped through card by
// card. Every pack ripped is logged in marks.json (`ripLog`) so the film can say "pack N of M".
// GORAL_URL=http://127.0.0.1:8780 node scripts/film-capture.mjs
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const OUT = resolve(import.meta.dirname, '../test-results/film');
const MAX_EXTRA = Number(process.env.FILM_MAX_EXTRA || 16);
const TARGET = Number(process.env.FILM_TARGET_RARITY || 3);
mkdirSync(OUT, { recursive: true });
const marks = { phone: {}, desktop: {}, ripLog: [] };

const TAP_OVERLAY = () => {
  const css = '.film-tap{position:fixed;z-index:2147483647;pointer-events:none;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid rgba(255,255,255,.95);background:rgba(255,255,255,.22);box-shadow:0 0 0 2px rgba(10,4,32,.35);transition:transform .45s ease-out,opacity .45s ease-out}';
  const add = () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
  if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  let ring = null;
  addEventListener('pointerdown', (e) => { ring = document.createElement('div'); ring.className = 'film-tap'; ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`; document.documentElement.appendChild(ring); }, true);
  addEventListener('pointermove', (e) => { if (ring) { ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`; } }, true);
  addEventListener('pointerup', () => { const r = ring; ring = null; if (!r) return; requestAnimationFrame(() => { r.style.transform = 'scale(1.7)'; r.style.opacity = '0'; }); setTimeout(() => r.remove(), 600); }, true);
};

async function record(kind, viewport, scale, fn) {
  const dir = resolve(OUT, `${kind}-frames`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${scale}`] });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, ...(kind === 'phone' ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(TAP_OVERLAY);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const f = `f${String(frames.length).padStart(6, '0')}.jpg`;
    writeFileSync(resolve(dir, f), Buffer.from(data, 'base64'));
    frames.push({ f, t: metadata.timestamp ?? Date.now() / 1000 });
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  const w = Math.round(viewport.width * scale), h = Math.round(viewport.height * scale);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: w, maxHeight: h, everyNthFrame: 1 });
  const t0 = Date.now() / 1000;
  const mark = (name) => { marks[kind][name] = Number((Date.now() / 1000 - t0).toFixed(2)); console.log(kind, name, marks[kind][name]); };
  const wait = (s) => page.waitForTimeout(s * 1000);
  try { await fn(page, mark, wait); } finally {
    await cdp.send('Page.stopScreencast').catch(() => {});
    await ctx.close();
    await browser.close();
    const end = Date.now() / 1000;
    const lines = [];
    frames.forEach((x, i) => { const start = i === 0 ? t0 : x.t; const next = frames[i + 1]?.t ?? end; lines.push(`file '${x.f}'`, `duration ${Math.max(0.001, next - start).toFixed(4)}`); });
    if (frames.length) lines.push(`file '${frames[frames.length - 1].f}'`);
    writeFileSync(resolve(dir, 'list.txt'), lines.join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', resolve(dir, 'list.txt'), '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-c:v', 'libx264', '-crf', '15', '-preset', 'medium', resolve(OUT, `${kind}.mp4`)]);
    console.log(kind, `${frames.length} frames → ${kind}.mp4 (${w}x${h})`);
  }
}

async function tear(page, seconds = 1.2) {
  const b = await page.locator('.tear-strip').boundingBox();
  await page.mouse.move(b.x + 22, b.y + b.height / 2);
  await page.mouse.down();
  const n = 30;
  for (let i = 1; i <= n; i++) { await page.mouse.move(b.x + 22 + ((b.width - 26) * i) / n, b.y + b.height / 2); await page.waitForTimeout((seconds * 1000) / n); }
  await page.mouse.up();
}

/** 'slow' steps every card; 'fast' skips to the total; 'auto' steps slowly when the pack holds a Rare or better. */
async function ripFlow(page, mark, wait, label, mode) {
  let drawn = null;
  const onResp = async (r) => {
    if (!/\/api\/pack\/\d+\/cards$/.test(r.url()) || r.status() !== 200) return;
    const b = await r.json().catch(() => null);
    if (b?.state === 2 && b.cards?.length) drawn = b;
  };
  page.on('response', onResp);
  await page.locator('.tear-strip').waitFor();
  await wait(mode === 'slow' ? 1.6 : 0.5);
  mark(`${label}-tear`);
  await tear(page, mode === 'slow' ? 1.4 : 0.7);
  if (await page.getByText('Before your first pack').isVisible({ timeout: 1500 }).catch(() => false)) {
    mark(`${label}-statement`);
    await wait(1.0);
    for (const c of await page.locator('.statement input[type=checkbox]').all()) { await c.check(); await wait(0.4); }
    await wait(0.4);
    await page.getByRole('button', { name: 'Confirm' }).click();
  }
  mark(`${label}-drawing`);
  await page.locator('.reveal .card').waitFor({ timeout: 120_000 });
  mark(`${label}-reveal`);
  for (let i = 0; i < 20 && !drawn; i++) await wait(0.1);
  page.off('response', onResp);
  const best = drawn ? Math.max(...drawn.cards.map((c) => c.rarity)) : -1;
  marks.ripLog.push({ label, packId: drawn?.packId ?? null, best, cards: drawn?.cards.map((c) => `${c.rarityName} ${c.mult}x`) ?? null, totalUsd: drawn?.totalUsd ?? null });
  const slow = mode === 'slow' || (mode === 'auto' && best >= 2);
  if (slow) {
    if (drawn.cards[0].rarity >= 2) mark(`${label}-rare`);
    await wait(drawn.cards[0].rarity >= 2 ? 4 : 2.4);
    for (let i = 0; i < drawn.cards.length - 1; i++) {
      await page.getByRole('button', { name: /Next card|See the pack total/ }).click();
      mark(`${label}-card${i + 2}`);
      if (drawn.cards[i + 1].rarity >= 2) mark(`${label}-rare`);
      await wait(drawn.cards[i + 1].rarity >= 2 ? 4.2 : 2.0);
    }
    await page.getByRole('button', { name: 'See the pack total' }).click();
  } else {
    await wait(0.9);
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  await page.getByText('Pack total').waitFor();
  mark(`${label}-total`);
  await wait(slow ? 3 : 1.0);
  return { best, packId: drawn?.packId };
}

await record('phone', { width: 375, height: 812 }, 2, async (page, mark, wait) => {
  await page.goto(`${URL_}/#packs`);
  await page.locator('.buybox h2').waitFor();
  await page.locator('.spark figcaption').waitFor({ timeout: 30_000 }).catch(() => {});
  await wait(1);
  mark('packs');
  await wait(2.2);
  for (const i of [1, 2, 3, 0]) { await page.locator('.dots button').nth(i).click(); await wait(1.0); }
  mark('wallet');
  await page.getByRole('button', { name: 'Connect' }).click();
  await wait(0.8);
  await page.getByRole('button', { name: 'Get test USDC' }).click();
  await page.locator('.wallet-chip b').filter({ hasText: '$25' }).waitFor({ timeout: 25_000 });
  await wait(0.8);
  mark('odds');
  await page.getByRole('button', { name: 'Odds' }).click();
  await page.locator('.odds-table').waitFor();
  await wait(3.5);
  await page.getByRole('button', { name: 'Close' }).click();
  await wait(0.5);
  mark('rip');
  await page.locator('.buybox .btn.accent').click();
  const first = await ripFlow(page, mark, wait, 'nvda', 'slow');
  marks.phone.firstPack = first.packId;
  mark('more');
  let rare = first.best >= TARGET ? first : null;
  for (let k = 2; !rare && k <= MAX_EXTRA + 1; k++) {
    await page.getByRole('button', { name: 'Rip another' }).click();
    await wait(0.3);
    const r = await ripFlow(page, mark, wait, `nvda${k}`, 'auto');
    if (r.best >= TARGET) { rare = r; marks.phone.rarePack = k; marks.phone.rarePackId = r.packId; }
  }
  marks.phone.packsRipped = marks.ripLog.length;
  mark('more-end');
  await page.getByRole('button', { name: 'Open binder' }).click();
  await page.locator('.binder-grid .card').first().waitFor({ timeout: 20_000 });
  await wait(1);
  mark('binder');
  await wait(2.4);
  // sell a Common (the last card in the grid), not the rare one
  await page.locator('.binder-grid .card').last().click();
  await wait(1.2);
  mark('sell');
  await page.getByRole('button', { name: 'Sell for USDC' }).click();
  await page.getByText(/KyberSwap quotes/).waitFor({ timeout: 40_000 });
  mark('sell-quote');
  await wait(2.6);
  await page.getByRole('button', { name: 'Sell now' }).click();
  await page.getByText(/Sold card #/).waitFor({ timeout: 60_000 });
  mark('sold');
  await wait(2.2);
  // gift a sealed pack to a Basename, locked for three days
  await page.goto(`${URL_}/#gifts`);
  await page.getByRole('button', { name: 'Send' }).click();
  await wait(0.8);
  mark('gift');
  await page.getByLabel('To').pressSequentially('jesse.base.eth', { delay: 45 });
  await page.getByLabel('To').blur();
  await page.getByText('→ 0x2211').waitFor({ timeout: 20_000 });
  const d = new Date(Date.now() + 3 * 86400_000);
  await page.getByLabel('Unlocks').fill(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  await wait(1.2);
  await page.getByRole('button', { name: /Send a sealed/ }).click();
  await page.getByText(/Sent\. It's in their inbox/).waitFor({ timeout: 60_000 });
  mark('gift-sent');
  await wait(2.2);
  await page.getByRole('button', { name: 'Secret Santa' }).click();
  await wait(0.8);
  mark('santa');
  await page.getByLabel('Name').pressSequentially('Desk 4 Santa', { delay: 45 });
  await page.getByRole('button', { name: 'Create circle' }).click();
  await page.getByText('Desk 4 Santa').first().waitFor({ timeout: 40_000 });
  await page.getByRole('button', { name: /^Join/ }).first().click();
  await page.getByText("You're in").first().waitFor({ timeout: 60_000 });
  mark('santa-in');
  await wait(2.5);
  // community: react to the rare pull
  await page.goto(`${URL_}/#feed`);
  await page.locator('.pull').first().waitFor({ timeout: 20_000 });
  await wait(1);
  mark('feed');
  await page.locator('.pull').first().locator('.react').first().click();
  await page.locator('.pull .react.on').first().waitFor({ timeout: 40_000 });
  mark('reacted');
  await wait(2.5);
  // agent
  await page.goto(`${URL_}/#agent`);
  await wait(0.8);
  mark('agent');
  await page.getByRole('button', { name: 'What are the odds of a Grail in the NVIDIA pack?' }).click();
  await page.locator('.msg.bot').first().waitFor({ timeout: 60_000 });
  mark('agent-answer');
  await wait(6);
  await page.getByPlaceholder(/Ask about odds/).pressSequentially('Gift a sealed Tesla pack to jesse.base.eth', { delay: 30 });
  await page.getByRole('button', { name: 'Send' }).click();
  await page.locator('.offer').waitFor({ timeout: 60_000 });
  mark('agent-gift');
  await wait(4);
});

await record('desktop', { width: 1440, height: 900 }, 4 / 3, async (page, mark, wait) => {
  await page.goto(`${URL_}/`);
  await page.locator('.hero h1').waitFor();
  await page.locator('.float-card .card, .float-card p').first().waitFor({ timeout: 20_000 });
  await wait(1.2);
  mark('landing');
  await wait(3.5);
  await page.mouse.wheel(0, 700);
  await wait(2.5);
  mark('landing-scroll');
  await page.locator('#fair').scrollIntoViewIfNeeded();
  await wait(3);
  mark('fair');
  await page.locator('.table').scrollIntoViewIfNeeded();
  await wait(3);
  mark('feeds');
  await page.goto(`${URL_}/#flip`);
  await wait(0.8);
  const pid = marks.phone.rarePackId ?? marks.phone.firstPack;
  const cards = await (await fetch(`${URL_}/api/pack/${pid}/cards`)).json();
  const best = cards.cards.reduce((a, c) => (c.rarity > a.rarity ? c : a), cards.cards[0]);
  marks.desktop.flipCard = best.id;
  await page.getByPlaceholder(/Card number/).pressSequentially(String(best.id), { delay: 80 });
  mark('flip');
  await page.getByRole('button', { name: 'Flip: verify' }).click();
  await page.locator('.verdict').waitFor({ timeout: 40_000 });
  mark('flip-verdict');
  await wait(3);
  await page.mouse.wheel(0, 520);
  await wait(3.5);
  mark('flip-roll');
  await page.mouse.wheel(0, 560);
  await wait(3.5);
  await page.goto(`${URL_}/#feed`);
  await page.getByRole('button', { name: 'Leaderboards' }).click();
  await page.locator('.podium').waitFor({ timeout: 30_000 });
  await wait(0.8);
  mark('leaderboards');
  await wait(3.5);
});

writeFileSync(resolve(OUT, 'marks.json'), JSON.stringify(marks, null, 2));
console.log('marks written', resolve(OUT, 'marks.json'));
console.log('rips:', marks.ripLog.map((r) => `${r.label}:${r.best}`).join(' '));
