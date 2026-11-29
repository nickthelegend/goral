/* Share-card unit tests (no chain): every layout draws a 1200x630 PNG from a pull's record, the same input always gives
 * the same bytes, and a viewer's caption is cleaned before it is drawn.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { SHARE_STYLES, cleanCaption, renderShareCard, type ShareData } from '../src/share.ts';

const pull: ShareData = {
  packId: 6, totalUsd: 5.8, priceUsd: 1, who: 'sample.base.eth', fork: true, requestId: '0x' + 'ab'.repeat(32),
  cards: [{ rarity: 2, mult: 2, stock: 'NVDA' }, { rarity: 0, mult: 0.5, stock: 'NVDA' }, { rarity: 5, mult: 25, stock: 'NVDA' }],
};

describe('share cards', () => {
  it('draws every layout at 1200x630, the same bytes for the same pull', async () => {
    for (const s of SHARE_STYLES) {
      const a = await renderShareCard(pull, s, 'gm');
      const m = await sharp(a).metadata();
      expect([m.width, m.height, m.format]).toEqual([1200, 630, 'png']);
      expect(Buffer.compare(a, await renderShareCard(pull, s, 'gm'))).toBe(0);
    }
  });
  it('cleans a caption: control characters out, spaces collapsed, at most 48 characters', () => {
    expect(cleanCaption('  gm\u0000\u0007   from\n\nthe  trenches ')).toBe('gm from the trenches');
    expect(cleanCaption('x'.repeat(90))).toHaveLength(48);
    expect(cleanCaption(undefined)).toBe('');
  });
});
