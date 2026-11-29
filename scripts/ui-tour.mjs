// UI tour on the fork: drives the real web app in Chromium like a person would (fork wallet, test USDC, drag-to-tear,
// the age/US statement, the reveal, the binder, a card, Flip, the agent) and saves screenshots to docs/shots/ plus a
// screen recording of the phone run to test-results/video/ (film footage). Every number on screen is live.
//   GORAL_URL=http://127.0.0.1:8780 node scripts/ui-tour.mjs [--video] [--no-agent]
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const ROOT = resolve(import.meta.dirname, '..');
const SHOTS = resolve(ROOT, 'docs/shots');
const VIDEO = resolve(ROOT, 'test-results/video');
const video = process.argv.includes('--video');
const agent = !process.argv.includes('--no-agent');
mkdirSync(SHOTS, { recursive: true });
mkdirSync(VIDEO, { recursive: true });
const log = (...a) => console.log(...a);
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push([name, 'ok']); log(`✓ ${name}`); } catch (e) { results.push([name, e.message.split('\n')[0]]); log(`✗ ${name}: ${e.message.split('\n')[0]}`); }
};

const browser = await chromium.launch();
const shot = (page, name) => page.screenshot({ path: resolve(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 86 });

async function tearOpen(page) {
  const strip = page.locator('.tear-strip');
  const b = await strip.boundingBox();
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) { await page.mouse.move(b.x + 20 + ((b.width - 24) * i) / 16, b.y + b.height / 2); await page.waitForTimeout(35); }
  await page.mouse.up();
}

// ------------------------------------------------------------------ phone
{
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, ...(video ? { recordVideo: { dir: VIDEO, size: { width: 750, height: 1624 } } } : {}) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log('page error:', e.message));
  await step('phone: packs', async () => {
    await page.goto(`${URL_}/#packs`);
    await page.locator('.buybar h2').waitFor();
    await page.waitForTimeout(1200);
    await shot(page, '01-packs-375');
  });
  await step('phone: fork wallet + test USDC', async () => {
    await page.getByRole('button', { name: 'Use fork wallet' }).click();
    await page.getByRole('button', { name: 'Get test USDC' }).click();
    await page.locator('.bal').filter({ hasText: '$25' }).waitFor({ timeout: 20_000 });
  });
  await step('phone: odds sheet', async () => {
    await page.getByRole('button', { name: "What's inside" }).click();
    await page.locator('.odds table').waitFor();
    await page.waitForTimeout(400);
    await shot(page, '02-odds-375');
    await page.getByRole('button', { name: 'Close' }).click();
  });
  await step('phone: rip (drag to tear, statement, Entropy, reveal)', async () => {
    await page.locator('.buy-cta .btn.big').click();
    await page.locator('.tear-strip').waitFor();
    await page.waitForTimeout(800);
    await shot(page, '03-tear-375');
    await tearOpen(page);
    await page.getByText('Before your first pack').waitFor();
    await page.waitForTimeout(300);
    await shot(page, '04-statement-375');
    for (const c of await page.locator('.attest input[type=checkbox]').all()) await c.check();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await page.locator('.reveal-card').waitFor({ timeout: 90_000 });
    await page.waitForTimeout(900);
    await shot(page, '05-reveal-375');
    for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: /Next card|See the pack total/ }).click(); await page.waitForTimeout(1100); }
    await page.getByRole('button', { name: 'See the pack total' }).click();
    await page.locator('.summary').waitFor();
    await page.waitForTimeout(600);
    await shot(page, '06-total-375');
  });
  await step('phone: binder + card', async () => {
    await page.getByRole('button', { name: 'Open binder' }).click();
    await page.locator('.grid .card').first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(600);
    await shot(page, '07-binder-375');
    await page.locator('.grid .card').first().click();
    await page.locator('.card-detail').waitFor();
    await page.waitForTimeout(500);
    await shot(page, '08-card-375');
    await page.getByRole('button', { name: 'Flip: verify' }).click();
    await page.locator('.verdict.ok').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(400);
    await shot(page, '09-flip-375');
  });
  if (agent) await step('phone: agent', async () => {
    await page.locator('.tabbar button', { hasText: 'Agent' }).click();
    await page.getByRole('button', { name: 'What are the odds of a Grail in the NVIDIA pack?' }).click();
    await page.locator('.msg.bot').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(6000);
    await shot(page, '10-agent-375');
  });
  await ctx.close();
}

// ------------------------------------------------------------------ desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await step('desktop: packs', async () => {
    await page.goto(`${URL_}/#packs`);
    await page.locator('.buybar h2').waitFor();
    await page.waitForTimeout(1200);
    await shot(page, '11-packs-1440');
    await page.locator('.shelf-item').nth(2).click();
    await page.waitForTimeout(700);
    await shot(page, '12-packs-spacex-1440');
  });
  await step('desktop: flip', async () => {
    await page.goto(`${URL_}/#flip`);
    await page.getByPlaceholder('Card #').fill('3');
    await page.locator('.flip-form button').click();
    await page.locator('.verdict.ok').waitFor({ timeout: 20_000 });
    await page.waitForTimeout(400);
    await shot(page, '13-flip-1440');
  });
  await ctx.close();
}
await browser.close();
const ok = results.filter((r) => r[1] === 'ok').length;
log(`\n${ok} / ${results.length} UI steps passed; shots in docs/shots${video ? ', video in test-results/video' : ''}`);
process.exit(ok === results.length ? 0 : 1);
