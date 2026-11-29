// Film footage: records the real app on the fork, phone (375 @2x) and desktop (1440), paced for a film, and writes
// test-results/film/marks.json with the second each beat starts in each recording. Nothing is staged: every pull is
// whatever Pyth Entropy draws. GORAL_URL=http://127.0.0.1:8780 node scripts/film-capture.mjs
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const OUT = resolve(import.meta.dirname, '../test-results/film');
mkdirSync(OUT, { recursive: true });
const marks = { phone: {}, desktop: {} };
const browser = await chromium.launch();

async function record(kind, viewport, scale, fn) {
  const dir = resolve(OUT, kind);
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, ...(kind === 'phone' ? { isMobile: true, hasTouch: true } : {}), recordVideo: { dir, size: { width: viewport.width * 2, height: viewport.height * 2 } } });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const mark = (name) => { marks[kind][name] = Number(((Date.now() - t0) / 1000).toFixed(2)); console.log(kind, name, marks[kind][name]); };
  const wait = (s) => page.waitForTimeout(s * 1000);
  page.on('pageerror', (e) => console.log('page error:', e.message));
  try { await fn(page, mark, wait); } finally {
    await ctx.close();
    const f = readdirSync(dir).filter((x) => x.endsWith('.webm')).sort().pop();
    if (f) renameSync(resolve(dir, f), resolve(OUT, `${kind}.webm`));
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

async function ripFlow(page, mark, wait, label, { slow }) {
  await page.locator('.tear-strip').waitFor();
  await wait(slow ? 1.6 : 0.6);
  mark(`${label}-tear`);
  await tear(page, slow ? 1.4 : 0.7);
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
  if (slow) {
    await wait(2.6);
    for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: /Next card|See the pack total/ }).click(); mark(`${label}-card${i + 2}`); await wait(2.2); }
    await page.getByRole('button', { name: 'See the pack total' }).click();
  } else {
    await wait(1.2);
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  await page.locator('.summary').waitFor();
  mark(`${label}-total`);
  await wait(slow ? 3 : 1.4);
}

await record('phone', { width: 375, height: 812 }, 2, async (page, mark, wait) => {
  await page.goto(`${URL_}/#packs`);
  await page.locator('.buybar h2').waitFor();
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
  await ripFlow(page, mark, wait, 'nvda', { slow: true });
  // Tesla and SpaceX for the Musk-verse set
  for (const [i, label] of [[1, 'tsla'], [2, 'spcx']]) {
    await page.locator('.rip .rip-head .icon-btn').click();
    await wait(0.6);
    await page.locator('.dots button').nth(i).click();
    await wait(0.8);
    mark(`${label}-open`);
    await page.locator('.buy-cta .btn.big').click();
    await ripFlow(page, mark, wait, label, { slow: false });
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

await record('desktop', { width: 1440, height: 900 }, 1, async (page, mark, wait) => {
  await page.goto(`${URL_}/#packs`);
  await page.locator('.buybar h2').waitFor();
  await wait(1);
  mark('packs');
  await wait(2);
  for (const i of [1, 2, 3, 0]) { await page.locator('.dots button').nth(i).click(); await wait(1.4); }
  mark('feed');
  await page.mouse.wheel(0, 420);
  await wait(3);
});

await browser.close();
writeFileSync(resolve(OUT, 'marks.json'), JSON.stringify(marks, null, 2));
console.log('marks written', resolve(OUT, 'marks.json'));
