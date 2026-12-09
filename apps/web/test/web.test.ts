// Copyright (c) 2026 Nivesh Gajengi. MIT License.
// The web app's pure helpers: how numbers, times and errors read to a collector. Run: pnpm --filter @goral/web test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ago, chance, plural, until, usd } from '../src/api.ts';
import { REVERTS, friendlyError } from '../src/errors.ts';

describe('numbers and times', () => {
  it('pluralises every count, singular only for one', () => {
    assert.equal(plural(1, 'day'), '1 day');
    assert.equal(plural(3, 'day'), '3 days');
    assert.equal(plural(0, 'card'), '0 cards');
    assert.equal(plural(1200, 'pack'), '1,200 packs');
  });
  it('shows rare odds as 1 in N and common ones as a percent', () => {
    assert.equal(chance(50_000), '1 in 50,000');
    assert.equal(chance(1, 713_000), '71.3%');
  });
  it('prints dollars with cents, three places below ten cents, and none above a thousand', () => {
    assert.equal(usd(1), '$1.00');
    assert.equal(usd(0.0998), '$0.100');
    assert.equal(usd(1234.5), '$1,235');
    assert.equal(usd(null), '—');
  });
  it('says how long ago and how long until, in the right unit', () => {
    const now = Date.now() / 1000;
    assert.equal(ago(now - 10), 'just now');
    assert.equal(ago(now - 600), '10 min ago');
    assert.equal(until(now - 5), 'open now');
    assert.equal(until(now + 86_400 * 3 + 60), 'in 3 days');
  });
});

describe('errors in plain words', () => {
  it('names a contract revert by its custom error', () => {
    const e = new Error('The contract function "buyPack" reverted.\n\nError: SoldOut(uint256 free, uint256 needed)\n  (12, 40)');
    assert.equal(friendlyError(e).text, REVERTS.SoldOut);
    assert.ok(friendlyError(e).raw?.includes('buyPack'));
  });
  it('does not match an error name inside a longer word', () => {
    assert.notEqual(friendlyError(new Error('SoldOutXYZ happened')).text, REVERTS.SoldOut);
  });
  it('treats a cancelled wallet prompt as a choice, not a failure, with nothing to expand', () => {
    const r = friendlyError(new Error('User rejected the request.'));
    assert.match(r.text, /cancelled/);
    assert.equal(r.raw, null);
  });
  it('explains a short balance', () => {
    assert.match(friendlyError(new Error('ERC20: transfer amount exceeds balance')).text, /Not enough USDC or ETH/);
  });
  it("uses viem's short message for a long error and keeps the full text", () => {
    const e = Object.assign(new Error('x'.repeat(400)), { shortMessage: 'Execution reverted for an unknown reason.' });
    const r = friendlyError(e);
    assert.equal(r.text, 'Execution reverted for an unknown reason.');
    assert.ok(r.raw && r.raw.length > 400);
  });
  it('leaves a short readable message as it is', () => {
    assert.deepEqual(friendlyError(new Error('Setup required: CDP_API_KEY')), { text: 'Setup required: CDP_API_KEY', raw: null });
  });
});
