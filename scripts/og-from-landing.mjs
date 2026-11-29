// The OG / social image is the real landing's hero, not a drawing: a 1200x630 screenshot of the live page (its headline,
// 3D objects and the live last-pull line), saved as assets/brand/og.jpg and og.webp. Also renders the gold ג icon as
// assets/brand/icon.png and apple-touch-icon.png from apps/web/public/favicon.svg.
//   GORAL_URL=http://127.0.0.1:8780 node scripts/og-from-landing.mjs
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const URL_ = process.env.GORAL_URL || 'http://127.0.0.1:8780';
const ROOT = resolve(import.meta.dirname, '..');
const BRAND = resolve(ROOT, 'assets/brand');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${URL_}/`);
  await page.locator('.l-hero h1').waitFor();
  await page.locator('.l-sub b').waitFor({ timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(BRAND, 'og.jpg'), type: 'jpeg', quality: 88 });
  const svg = readFileSync(resolve(ROOT, 'apps/web/public/favicon.svg'), 'utf8');
  for (const [file, size] of [['icon.png', 1024], ['apple-touch-icon.png', 180]]) {
    const p = await browser.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<body style="margin:0;background:#141210">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
    await p.screenshot({ path: resolve(BRAND, file), type: 'png', omitBackground: false });
    await p.close();
  }
  console.log('wrote assets/brand/og.jpg, icon.png, apple-touch-icon.png');
} finally {
  await browser.close();
}
