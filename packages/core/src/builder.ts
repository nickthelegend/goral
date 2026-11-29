/* Base Builder Codes (ERC-8021): a suffix on each transaction's calldata that attributes it to Goral on Base's
 * dashboard. The code comes from base.dev (BASE_BUILDER_CODE / VITE_BASE_BUILDER_CODE); contracts ignore the suffix.
 * Without a code nothing is appended and the app shows Setup required.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { Attribution } from 'ox/erc8021';
import type { Hex } from 'viem';

export const ERC8021_MARKER = '80218021802180218021802180218021';

export const validCode = (c?: string | null) => (c && /^[\x21-\x7e]{1,64}$/.test(c.trim()) ? c.trim() : null);

export function builderSuffix(code: string | null | undefined): Hex | null {
  const c = validCode(code);
  return c ? (Attribution.toDataSuffix({ codes: [c] }) as Hex) : null;
}

export function withSuffix(data: Hex, code: string | null | undefined): Hex {
  const s = builderSuffix(code);
  if (!s) return data;
  return data.toLowerCase().endsWith(s.slice(2).toLowerCase()) ? data : ((data + s.slice(2)) as Hex);
}

/** Reads the builder codes back out of calldata, or null without an ERC-8021 suffix. */
export function readBuilderCodes(data: Hex): string[] | null {
  const h = data.slice(2).toLowerCase();
  if (!h.endsWith(ERC8021_MARKER)) return null;
  const body = h.slice(0, -ERC8021_MARKER.length);
  if (parseInt(body.slice(-2), 16) !== 0) return null;
  const len = parseInt(body.slice(-4, -2), 16);
  const hex = body.slice(-4 - len * 2, -4);
  let s = '';
  for (let i = 0; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return s.split(',');
}
