/* Redraws a pull's share card from its recorded on-chain data (the same renderer the /api/share route uses).
 *   npx tsx scripts/render-share.ts <out.png> '<ShareData JSON>'
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { writeFileSync } from 'node:fs';
import { renderShareCard, type ShareData } from '../src/share.ts';

const [out, json] = process.argv.slice(2);
if (!out || !json) throw new Error("usage: render-share.ts <out.png> '<ShareData JSON>'");
writeFileSync(out, await renderShareCard(JSON.parse(json) as ShareData));
console.log('wrote', out);
