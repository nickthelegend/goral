// Film footage v3: records the real app on the fork, phone (375 CSS px at 2x device pixels, so 750x1624 frames) and
// desktop (1440 CSS px at 1.333x, so 1920x1200 frames), with Chrome's own screencast (with --force-device-scale-factor) instead of Playwright's
// recordVideo (which records at CSS size, so the v2 phone footage was 375 px upscaled). A white ring marks each tap
// and drag so viewers see where the finger goes (a capture overlay, not part of the app).
//
// Nothing is staged. The first NVIDIA pack is shown whatever it draws. Then more NVIDIA packs are ripped at normal
// speed until one holds a Rare (2x) or better, at most MAX_EXTRA; that pack is stepped through card by card. Every
// pack ripped is counted in marks.json (`ripLog`) so the film can say "pack N of M".
// GORAL_URL=http://127.0.0.1:8780 node scripts/film-capture.mjs
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const OUT = resolve(import.meta.dirname, '../test-results/film');
const MAX_EXTRA = Number(process.env.FILM_MAX_EXTRA || 16);
mkdirSync(OUT, { recursive: true });
const marks = { phone: {}, desktop: {}, ripLog: [] };

const TAP_OVERLAY = () => {
  const css = '.film-tap{position:fixed;z-index:2147483647;pointer-events:none;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid rgba(255,255,255,.95);background:rgba(255,255,255,.22);box-shadow:0 0 0 2px rgba(10,4,32,.35);transition:transform .45s ease-out,opacity .45s ease-out}';
  const add = () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };
  if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  let ring = null;
  addEventListener('pointerdown', (e) => {
    ring = document.createElement('div');
    ring.className = 'film-tap';
    ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`;
    document.documentElement.appendChild(ring);
  }, true);
  addEventListener('pointermove', (e) => { if (ring) { ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`; } }, true);
  addEventListener('pointerup', () => {
    const r = ring; ring = null;
    if (!r) return;
    requestAnimationFrame(() => { r.style.transform = 'scale(1.7)'; r.style.opacity = '0'; });
    setTimeout(() => r.remove(), 600);
  }, true);
};

async function record(kind, viewport, scale, fn) {
  const dir = resolve(OUT, `${kind}-frames`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  // Chrome's screencast ignores the context's deviceScaleFactor; the launch flag makes frames real device pixels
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
    // one concat list: each frame holds until the next one arrived; the first is held from t0
    const end = Date.now() / 1000;
    const lines = [];
    frames.forEach((x, i) => {
      const start = i === 0 ? t0 : x.t;
      const next = frames[i + 1]?.t ?? end;
      lines.push(`file '${x.f}'`, `duration ${Math.max(0.001, next - start).toFixed(4)}`);
    });
    if (frames.length) lines.push(`file '${frames[frames.length - 1].f}'`);
    writeFileSync(resolve(dir, 'list.txt'), lines.join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', resolve(dir, 'list.txt'), '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-c:v', 'libx264', '-crf', '15', '-preset', 'medium', resolve(OUT, `${kind}.mp4`)]);
    console.log(kind, `${frames.length} frames → ${kind}.mp4 (${w}x${h})`);
  }
}

async function tear(page, seconds = 1.2) {
  const b = await page.locator('.tear-strip').boundingBox();
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  const n = 30;
  for (let i = 1; i <= n; i++) { await page.mouse.move(b.x + 20 + ((b.width - 24) * i) / n, b.y + b.height / 2); await page.waitForTimeout((seconds * 1000) / n); }
  await page.mouse.up();
}

/** Rips the selected pack. `mode`: 'slow' steps through every card, 'fast' skips to the total, 'auto' steps slowly
 * only if the pack (read from the app's own /api/pack/:id/cards response) holds a Rare or better. */
async function ripFlow(page, mark, wait, label, mode, stock) {
  let drawn = null;
  const onResp = async (r) => {
    if (!/\/api\/pack\/\d+\/cards$/.test(r.url()) || r.status() !== 200) return;
    const b = await r.json().catch(() => null);
    if (b?.state === 2 && b.cards?.length) drawn = b;
  };
  page.on('response', onResp);
  await page.locator('.tear-strip').waitFor();
  await wait(mode === 'slow' ? 1.6 : 0.6);
  mark(`${label}-tear`);
  await tear(page, mode === 'slow' ? 1.4 : 0.8);
  const sheet = page.getByText('Before your first pack');
  if (await sheet.isVisible({ timeout: 1500 }).catch(() => false)) {
    mark(`${label}-statement`);
    await wait(1.2);
    for (const c of await page.locator('.attest input[type=checkbox]').all()) { await c.check(); await wait(0.45); }
    await wait(0.5);
    await page.getByRole('button', { name: 'Confirm' }).click();
  }
  mark(`${label}-drawing`);
  await page.locator('.reveal-card').waitFor({ timeout: 90_000 });
  mark(`${label}-reveal`);
  for (let i = 0; i < 20 && !drawn; i++) await wait(0.1);
  page.off('response', onResp);
  const best = drawn ? Math.max(...drawn.cards.map((c) => c.rarity)) : -1;
  marks.ripLog.push({ label, stock, packId: drawn?.packId ?? null, best, cards: drawn?.cards.map((c) => `${c.rarityName} ${c.mult}x`) ?? null, totalUsd: drawn?.totalUsd ?? null });
  const slow = mode === 'slow' || (mode === 'auto' && best >= 2);
  if (slow) {
    await wait(2.6);
    for (let i = 0; i < drawn.cards.length - 1; i++) {
      await page.getByRole('button', { name: /Next card|See the pack total/ }).click();
      mark(`${label}-card${i + 2}`);
      if (drawn.cards[i + 1].rarity >= 2) mark(`${label}-rare`);
      await wait(drawn.cards[i + 1].rarity >= 2 ? 4.2 : 2.2);
    }
    if (drawn.cards[0].rarity >= 2) marks.phone[`${label}-rare`] ??= marks.phone[`${label}-reveal`];
    await page.getByRole('button', { name: 'See the pack total' }).click();
  } else {
    await wait(1.0);
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  await page.locator('.summary').waitFor();
  mark(`${label}-total`);
  await wait(slow ? 3 : 1.2);
  return best;
}

await record('phone', { width: 375, height: 812 }, 2, async (page, mark, wait) => {
  await page.goto(`${URL_}/#packs`);
  await page.locator('.buybar h2').waitFor();
  await page.locator('.spark figcaption').waitFor({ timeout: 30_000 }).catch(() => {});
  await wait(1);
  mark('packs');
  await wait(2.5);
  for (const i of [1, 2, 3, 0]) { await page.locator('.dots button').nth(i).click(); await wait(1.1); }
  mark('wallet');
  await page.getByRole('button', { name: 'Use fork wallet' }).click();
  await wait(0.8);
  await page.getByRole('button', { name: 'Get test USDC' }).click();
  await page.locator('.bal').filter({ hasText: '$25' }).waitFor({ timeout: 20_000 });
  await wait(1);
  mark('odds');
  await page.getByRole('button', { name: "What's inside" }).click();
  await page.locator('.odds table').waitFor();
  await wait(4);
  await page.getByRole('button', { name: 'Close' }).click();
  await wait(0.6);
  mark('rip');
  await page.locator('.buy-cta .btn.big').click();
  await ripFlow(page, mark, wait, 'nvda', 'slow', 'NVDA');
  // more NVIDIA packs, at normal speed, until one holds a Rare or better (or MAX_EXTRA packs)
  mark('more');
  for (let k = 2; k <= MAX_EXTRA + 1; k++) {
    await page.getByRole('button', { name: 'Rip another' }).click();
    await wait(0.4);
    const best = await ripFlow(page, mark, wait, `nvda${k}`, 'auto', 'NVDA');
    if (best >= 2) { marks.phone.rarePack = k; break; }
  }
  mark('more-end');
  // Tesla and SpaceX for the Musk-verse set
  for (const [i, label] of [[1, 'tsla'], [2, 'spcx']]) {
    await page.locator('.rip .rip-head .icon-btn').click();
    await wait(0.6);
    await page.locator('.dots button').nth(i).click();
    await wait(0.8);
    mark(`${label}-open`);
    await page.locator('.buy-cta .btn.big').click();
    await ripFlow(page, mark, wait, label, 'fast', label.toUpperCase());
  }
  await page.getByRole('button', { name: 'Open binder' }).click();
  await page.locator('.grid .card').first().waitFor({ timeout: 20_000 });
  await wait(1);
  mark('binder');
  await wait(2.5);
  const claim = page.getByRole('button', { name: 'Claim set bonus' }).first();
  if (await claim.isVisible().catch(() => false)) {
    mark('claim');
    await claim.click();
    await page.locator('.note.ok').waitFor({ timeout: 30_000 });
    mark('claimed');
    await wait(2.5);
  }
  await page.locator('.grid .card').first().click();
  await page.locator('.card-detail').waitFor();
  mark('card');
  await wait(2.5);
  await page.getByRole('button', { name: /Burn for/ }).click();
  await page.locator('.note.ok').waitFor({ timeout: 30_000 });
  mark('burned');
  await wait(2.5);
  await page.locator('.grid .card').first().click();
  await page.locator('.card-detail').waitFor();
  await wait(0.8);
  await page.getByRole('button', { name: 'Flip: verify' }).click();
  await page.locator('.verdict.ok').waitFor({ timeout: 20_000 });
  mark('flip');
  await wait(2.5);
  await page.mouse.wheel(0, 520);
  mark('flip-table');
  await wait(3.5);
  await page.locator('.tabbar button', { hasText: 'Agent' }).click();
  await wait(1);
  mark('agent');
  await page.getByRole('button', { name: 'What are the odds of a Grail in the NVIDIA pack?' }).click();
  await page.locator('.msg.bot').first().waitFor({ timeout: 60_000 });
  mark('agent-answer');
  await wait(7);
  await page.getByPlaceholder(/Ask about odds/).fill('Rip a SpaceX pack for me');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.locator('.rip-offer').waitFor({ timeout: 60_000 });
  mark('agent-rip');
  await wait(4);
});

await record('desktop', { width: 1440, height: 900 }, 4 / 3, async (page, mark, wait) => {
  await page.goto(`${URL_}/#packs`);
  await page.locator('.buybar h2').waitFor();
  await page.locator('.spark figcaption').waitFor({ timeout: 30_000 }).catch(() => {});
  await wait(1);
  mark('packs');
  await wait(2);
  for (const i of [1, 2, 3, 0]) { await page.locator('.dots button').nth(i).click(); await wait(1.4); }
  mark('feed');
  await page.mouse.wheel(0, 420);
  await wait(3);
});

writeFileSync(resolve(OUT, 'marks.json'), JSON.stringify(marks, null, 2));
console.log('marks written', resolve(OUT, 'marks.json'));
console.log('rips:', marks.ripLog.map((r) => `${r.label}:${r.best}`).join(' '));
