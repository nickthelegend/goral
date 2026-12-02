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
export const ATTEST = 'adult-not-us-allowed';

export function saleRestriction(c: Context) {
  if (process.env.GORAL_SALES === 'off') return { status: 503, code: 'sales_off', error: 'Pack sales are off on this server.' } as const;
  const hosted = process.env.GORAL_NETWORK === 'mainnet' || process.env.GORAL_REQUIRE_COUNTRY === '1';
  const edge = process.env.GORAL_COUNTRY_EDGE === 'vercel' ? 'x-vercel-ip-country' : 'cf-ipcountry';
  // The hosted origin must accept requests only from its configured edge, which overwrites this header.
  const raw = hosted ? c.req.header(edge) : c.req.header('cf-ipcountry') || c.req.header('x-vercel-ip-country') || c.req.header('x-goral-country');
  const country = raw?.trim().toUpperCase();
  if ((hosted || raw !== undefined) && (!country || !/^[A-Z]{2}$/.test(country) || country === 'XX')) {
    return { status: 451, code: 'country_unknown', error: 'Country unavailable. Pack sales require a verified location.' } as const;
  }
  if (country && blocked().has(country)) return { status: 451, code: 'geo_blocked', country, error: `Goral packs are not available in your country (${country}).` } as const;
  if (c.req.header('x-goral-attest') !== ATTEST) return { status: 451, code: 'attestation_required', error: 'Confirm you are 18 or older, not a US person, and allowed to buy random packs where you live.' } as const;
  return null;
}

export function geoGate() {
  return async (c: Context, next: Next) => {
    const restriction = saleRestriction(c);
    if (restriction) return c.json(restriction, restriction.status);
    await next();
  };
}
