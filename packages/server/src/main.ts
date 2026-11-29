/* Starts Goral's server (API, web, x402, agent) and, on a local fork, the Entropy keeper.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { startKeeper } from './keeper.ts';
import { network, rpcUrl } from './chain.ts';

const port = Number(process.env.PORT || 8780);
const selfUrl = () => process.env.GORAL_PUBLIC_URL || `http://127.0.0.1:${port}`;
const keeper = process.env.GORAL_KEEPER === 'off' ? null : startKeeper();
const app = createApp({ selfUrl, keeper });
serve({ fetch: app.fetch, port, hostname: process.env.HOST || '127.0.0.1' }, () => {
  console.log(`goral server on ${selfUrl()} (${network()}, ${rpcUrl()})${keeper ? `, Entropy keeper ${keeper.address}` : ''}`);
});
