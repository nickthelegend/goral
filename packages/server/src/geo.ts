/* Where Goral may sell packs. Two rules meet here:
 *  - Base Stocks Maxxing: projects that enable trading for US users are not eligible, and Coinbase's tokenized stocks
 *    are not offered to US persons. US IPs and US territories get HTTP 451.
 *  - Paid random packs with a cash-value prize are gambling in many places. GORAL_BLOCKED_COUNTRIES adds more ISO codes
 *    (docs/LEGAL.md lists the ones we block by default), and every rip needs the buyer's own statement: 18 or older,
 *    not a US person, and allowed to play where they live (header x-goral-attest: adult-not-us-allowed).
 * Reads (odds, binder, verification) stay open everywhere. GORAL_SALES=off turns every rip route off (503).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import type { Context, Next } from 'hono';

export const DEFAULT_BLOCKED = ['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM', 'CN', 'KR', 'SG', 'AU', 'BE', 'NL', 'FR', 'IT', 'ES', 'CA', 'GB', 'IR', 'KP', 'CU', 'SY', 'RU'];

export const blocked = () => new Set([...DEFAULT_BLOCKED, ...(process.env.GORAL_BLOCKED_COUNTRIES || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)]);
export const countryOf = (c: Context) => {
  const v = c.req.header('x-vercel-ip-country') || c.req.header('cf-ipcountry') || c.req.header('x-goral-country');
  return v ? v.trim().toUpperCase() : null;
};
export const ATTEST = 'adult-not-us-allowed';

export function geoGate() {
  return async (c: Context, next: Next) => {
    if (process.env.GORAL_SALES === 'off') return c.json({ error: 'Pack sales are off on this server.', code: 'sales_off' }, 503);
    const country = countryOf(c);
    if (!country && process.env.GORAL_REQUIRE_COUNTRY === '1') return c.json({ error: "This server can't tell which country you are in, so it doesn't sell packs.", code: 'country_unknown' }, 451);
    if (country && blocked().has(country)) return c.json({ error: `Goral packs are not available in your country (${country}).`, code: 'geo_blocked', country }, 451);
    if (c.req.header('x-goral-attest') !== ATTEST) return c.json({ error: 'Confirm you are 18 or older, not a US person, and allowed to buy random packs where you live.', code: 'attestation_required' }, 451);
    await next();
  };
}
