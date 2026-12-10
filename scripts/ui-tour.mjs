// UI tour on the fork: drives the real web app in Chromium like a person (fork wallet, test USDC, drag-to-tear, the
// statement, Chainlink VRF's reveal, the binder, an instant sell, a time-locked gift to a Basename, a Secret Santa circle,
// a holders' club, a reaction, Flip, the agent) at 375 px and 1440 px, and saves screenshots to docs/shots/.
// Every number on screen is live.   GORAL_URL=http://127.0.0.1:8780 node scripts/ui-tour.mjs [--no-agent]
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const ROOT = resolve(import.meta.dirname, '..');
const SHOTS = resolve(ROOT, process.env.GORAL_SHOTS_DIR || 'docs/shots');
const agent = !process.argv.includes('--no-agent') && process.env.E2E_NO_AGENT !== '1';
mkdirSync(SHOTS, { recursive: true });
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push([name, 'ok']); console.log(`✓ ${name}`); } catch (e) { results.push([name, e.message.split('\n')[0]]); console.log(`✗ ${name}: ${e.message.split('\n')[0]}`); }
};
// GORAL_BROWSER_CHANNEL=chrome uses the installed Google Chrome (headless, a fresh profile) when Playwright's own build isn't downloaded
const browser = await chromium.launch(process.env.GORAL_BROWSER_CHANNEL ? { channel: process.env.GORAL_BROWSER_CHANNEL } : {});
const shot = (page, name, full = false) => page.screenshot({ path: resolve(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 84, fullPage: full });
const noOverflow = async (page, where) => {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (o > 0) throw new Error(`${where}: horizontal overflow ${o}px`);
};

async function tearOpen(page) {
  const b = await page.locator('.tear-strip').boundingBox();
  await page.mouse.move(b.x + 22, b.y + b.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 18; i++) { await page.mouse.move(b.x + 22 + ((b.width - 26) * i) / 18, b.y + b.height / 2); await page.waitForTimeout(30); }
  await page.mouse.up();
}

async function slide(page, sel) {
  await page.locator(sel).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const k = await page.locator(sel).boundingBox();
  const t = await page.locator(sel).locator('xpath=..').boundingBox();
  await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) { await page.mouse.move(k.x + k.width / 2 + ((t.width - k.width) * i) / 16, k.y + k.height / 2); await page.waitForTimeout(25); }
  await page.mouse.up();
}

// ------------------------------------------------------------------ phone
{
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await step('phone: landing', async () => {
    await page.goto(`${URL_}/`);
    await page.locator('.l-hero h1').waitFor();
    await page.waitForTimeout(1500);
    await noOverflow(page, 'landing');
    await shot(page, '01-landing-375');
  });
  await step('phone: packs shelf, fork wallet, test USDC', async () => {
    await page.goto(`${URL_}/#packs`);
    await page.locator('.buybox h2').waitFor();
    await page.locator('.spark figcaption').waitFor({ timeout: 30_000 });
    await noOverflow(page, 'packs');
    await shot(page, '02-packs-375');
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.getByRole('button', { name: 'Get test USDC' }).click();
    await page.locator('.wallet-chip b').filter({ hasText: '$25' }).waitFor({ timeout: 25_000 });
  });
  await step('phone: odds sheet', async () => {
    await page.getByRole('button', { name: 'Odds' }).click();
    await page.locator('.odds-table').waitFor();
    await shot(page, '03-odds-375');
    await page.getByRole('button', { name: 'Close' }).click();
  });
  await step('phone: rip (tear, statement, Chainlink VRF, reveal, total)', async () => {
    await page.locator('.buybox .btn.accent').click();
    await page.locator('.tear-strip').waitFor();
    await shot(page, '04-tear-375');
    await tearOpen(page);
    await page.getByText('Before your first pack').waitFor();
    await shot(page, '05-statement-375');
    for (const c of await page.locator('.statement input[type=checkbox]').all()) await c.check();
    await page.getByRole('button', { name: 'Confirm' }).click();
    await page.locator('.reveal .card').waitFor({ timeout: 120_000 });
    await page.mouse.move(20, 20); // pointer off the card, so it rests flat after the flip
    await page.waitForTimeout(2400);
    await shot(page, '06-reveal-375');
    await page.getByRole('button', { name: 'Skip' }).click().catch(() => {});
    await page.getByText('Pack total').waitFor();
    await page.waitForTimeout(500);
    await shot(page, '07-total-375');
    await page.getByRole('button', { name: 'Open binder' }).click();
  });
  await step('phone: binder, card sheet, instant sell', async () => {
    await page.locator('.binder-grid .card').first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(800);
    await noOverflow(page, 'binder');
    await shot(page, '08-binder-375');
    await page.locator('.binder-grid .card').last().click();
    await page.getByRole('button', { name: 'Sell for USDC' }).click();
    await page.getByText(/KyberSwap quotes/).waitFor({ timeout: 40_000 });
    await shot(page, '09-sell-375');
    await slide(page, '.slide-knob');
    await page.getByText(/Sold card #/).waitFor({ timeout: 60_000 });
  });
  await step('phone: gift a sealed pack to a Basename, time-locked', async () => {
    await page.goto(`${URL_}/#gifts`);
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByLabel('To').fill('jesse.base.eth');
    await page.getByLabel('To').blur();
    await page.getByText('→ 0x2211').waitFor({ timeout: 20_000 });
    if (await page.getByLabel('Unlocks').inputValue()) throw new Error('Unlocks should start empty');
    await page.getByRole('button', { name: 'Dec 25' }).click(); // a time-locked gift, from the preset chip
    await shot(page, '10-gift-send-375');
    await page.getByRole('button', { name: /Send a sealed/ }).click();
    await page.getByText(/Sent\. It's in their inbox/).waitFor({ timeout: 60_000 });
  });
  await step('phone: Secret Santa circle', async () => {
    await page.goto(`${URL_}/#gifts`);
    await page.getByRole('button', { name: 'Secret Santa' }).click();
    await page.getByLabel('Name').fill('Desk 4 Santa');
    await page.getByRole('button', { name: 'Create circle' }).click();
    await page.getByText('Desk 4 Santa').first().waitFor({ timeout: 40_000 });
    await page.getByRole('button', { name: /^Join/ }).first().click();
    await page.getByText("You're in").first().waitFor({ timeout: 60_000 });
    await noOverflow(page, 'santa');
    await shot(page, '11-santa-375');
  });
  await step('phone: community feed, react on chain', async () => {
    await page.goto(`${URL_}/#feed`);
    await page.locator('.pull').first().waitFor({ timeout: 20_000 });
    await page.locator('.pull .react').first().click();
    await page.locator('.pull .react.on').first().waitFor({ timeout: 40_000 });
    await noOverflow(page, 'feed');
    await shot(page, '12-feed-375');
  });
  if (agent) await step('phone: agent with visible tool calls', async () => {
    await page.goto(`${URL_}/#agent`);
    await page.getByRole('button', { name: 'What are the odds of a Grail in the NVIDIA pack?' }).click();
    await page.locator('.msg.bot').first().waitFor({ timeout: 60_000 });
    await page.waitForTimeout(4000);
    await shot(page, '13-agent-375');
  });
  await step('collector: live edition, trade-up, verified result, badge and market at both widths', async () => {
    const capture = async (name) => {
      for (const [width, height] of [[375, 812], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(({ name, width }) => {
          const target = name === '22-trade-proof' ? '.trade-proof'
            : width === 375 && name === '20-limited-drop' ? '.buybox'
            : null;
          const top = target ? document.querySelector(target).getBoundingClientRect().top + scrollY - 66 : 0;
          scrollTo({ top, behavior: 'instant' });
        }, { name, width });
        await page.waitForTimeout(350);
        await noOverflow(page, name);
        await page.screenshot({ path: resolve(SHOTS, `${name}-${width}.jpg`), type: 'jpeg', quality: 92, scale: 'css', animations: 'disabled' });
      }
      await page.setViewportSize({ width: 375, height: 812 });
    };
    await page.goto(URL_);
    await page.locator('.drop-clock').waitFor();
    await page.locator('a.pill-primary').first().click();
    await page.locator('.buybox .drop-clock').waitFor();
    await capture('20-limited-drop');
    // Additional packs are bought by the test wallet through the same tear and VRF flow as a visitor.
    for (let n = 0; n < 8; n++) {
      await page.goto(`${URL_}/#trade`);
      await page.locator('#trade-tier').waitFor();
      if (await page.locator('.trade-options input').count() >= 5) break;
      const drop = await page.evaluate(async () => (await (await fetch('/api/packs')).json()).packs.find((p) => p.drop));
      await page.goto(`${URL_}/#packs/${drop.id}`);
      await page.locator('.buybox .btn.accent').click();
      await tearOpen(page);
      await page.locator('.reveal .card').waitFor({ timeout: 120_000 });
      await page.getByRole('button', { name: 'Skip' }).click();
      await page.getByRole('button', { name: 'Open binder' }).click();
      await page.locator('.binder-grid .card').first().waitFor();
    }
    for (let i = 0; i < 5; i++) await page.locator('.trade-options input').nth(i).check();
    await capture('21-trade-up');
    await page.getByRole('button', { name: /Burn five/ }).click();
    await page.getByRole('link', { name: /Verify the trade/ }).click({ timeout: 120_000 });
    await page.locator('.verdict.ok').waitFor();
    await page.locator('.trade-proof').scrollIntoViewIfNeeded();
    await capture('22-trade-proof');
    await page.goto(`${URL_}/#profile`);
    await page.getByRole('button', { name: 'Claim badge' }).first().click();
    await page.getByText('Earned · soulbound').first().waitFor();
    await capture('23-profile');
    await page.goto(`${URL_}/#binder`);
    await page.locator('.binder-grid .card').first().click();
    await page.getByRole('button', { name: 'List on market' }).click();
    await page.getByLabel('Asking price in USDC').fill('1.25');
    await page.getByRole('button', { name: 'List card', exact: true }).click();
    await page.getByText(/listed for 1.25 USDC/).waitFor({ timeout: 45_000 });
    await page.goto(`${URL_}/#market`);
    await page.getByRole('button', { name: 'Cancel listing' }).waitFor();
    await capture('24-card-market');
  });
  await ctx.close();
}

// ------------------------------------------------------------------ desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await step('desktop: landing (full page)', async () => {
    await page.goto(`${URL_}/`);
    await page.locator('.l-table tbody tr').first().waitFor({ timeout: 40_000 });
    await page.waitForTimeout(1500);
    await shot(page, '14-landing-1440');
    await shot(page, '15-landing-full-1440', true);
  });
  await step('desktop: packs', async () => {
    await page.goto(`${URL_}/#packs`);
    await page.locator('.spark figcaption').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(800);
    await shot(page, '16-packs-1440');
  });
  await step('desktop: a holders club, created and opened', async () => {
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.getByRole('button', { name: 'Get test USDC' }).click();
    await page.locator('.wallet-chip').waitFor({ timeout: 25_000 });
    await page.goto(`${URL_}/#clubs`);
    await page.getByLabel('Name').fill('Green Candles Only');
    await page.getByLabel('Motto').fill('We rip on Fridays');
    await page.getByRole('button', { name: 'Create club' }).click();
    await page.getByText('Green Candles Only').first().waitFor({ timeout: 40_000 });
    await page.getByText('Green Candles Only').first().click();
    await page.getByText('Shared binder').first().waitFor();
    await page.waitForTimeout(800);
    await shot(page, '17-club-1440');
  });
  await step('desktop: leaderboards', async () => {
    await page.goto(`${URL_}/#feed`);
    await page.getByRole('button', { name: 'Leaderboards' }).click();
    await page.locator('.podium').waitFor({ timeout: 30_000 });
    await shot(page, '18-leaderboards-1440');
  });
  await step('desktop: flip (VRF proof re-checked)', async () => {
    await page.goto(`${URL_}/#flip/1`);
    await page.locator('.verdict').waitFor({ timeout: 40_000 });
    if (!(await page.locator('.verdict.ok').count())) throw new Error('flip did not match');
    await shot(page, '19-flip-1440', true);
    // the draw-proof views used in the README, film plan and posts, retaken every run: the verdict and the proof at both widths
    await shot(page, '25-draw-proof-1440');
    // the phone view in its own phone context (resizing a desktop page mid-run captured a half-laid-out frame)
    const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const pp = await phone.newPage();
    await pp.goto(`${URL_}/#flip/1`);
    await pp.locator('.verdict.ok').waitFor({ timeout: 40_000 });
    await pp.waitForTimeout(600);
    await shot(pp, '25-draw-proof-375');
    await phone.close();
  });
  await step('shared pull opens the original pack and its proof at both widths', async () => {
    const { pulls } = await (await page.request.get(`${URL_}/api/feed`)).json();
    const pull = pulls.at(-1);
    if (!pull) throw new Error('No opened pack to share');
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${URL_}/share/${pull.packId}`);
      await page.getByRole('heading', { name: `Pack #${pull.packId}`, exact: true }).waitFor();
      const link = page.getByRole('link', { name: /Verify draw/ }).first();
      await link.waitFor();
      await noOverflow(page, 'shared pull');
      await link.click();
      await page.locator('.verdict.ok').waitFor({ timeout: 40_000 });
      await noOverflow(page, 'draw proof');
    }
  });
  await ctx.close();
}

await browser.close();
const ok = results.filter((r) => r[1] === 'ok').length;
console.log(`\n${ok} / ${results.length} UI steps passed; shots in ${SHOTS}`);
process.exit(ok === results.length ? 0 : 1);
