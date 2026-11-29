/* Goral's chat agent: Claude Haiku in a tool loop. It reads packs, odds and binders from Base, explains the odds
 * honestly, verifies any card from Pyth Entropy's events, prepares a rip for the user's own wallet to sign, and can
 * gift a pack by paying x402 from its own wallet inside a daily budget. Every tool call and result streams to the chat.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { getAddress, type Address } from 'viem';
import { binder, feed, packs, verifyCard } from './reads.ts';

export const MODEL = 'claude-haiku-5-5';

/** ANTHROPIC_API_KEY from the environment, or from the file GORAL_ANTHROPIC_ENV points at (never printed). */
export function anthropicKey(): string | null {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const f = process.env.GORAL_ANTHROPIC_ENV || resolve(homedir(), '.config/grokbot/anthropic.env');
  if (!existsSync(f)) return null;
  const m = readFileSync(f, 'utf8').match(/^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*"?([^"\n]+)"?/m);
  return m?.[1]?.trim() || null;
}

export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; result: unknown; ms: number }
  | { type: 'rip'; series: number; name: string; priceUsd: number }
  | { type: 'error'; message: string; setup?: boolean }
  | { type: 'done'; stopReason: string | null; usage: { input: number; output: number } };

export const TOOLS: Anthropic.Tool[] = [
  { name: 'list_packs', description: 'Every pack series on Goral right now: stock, live Chainlink price, pack price, cards per pack, published EV, and whether the vault can cover it.', input_schema: { type: 'object', properties: {} } },
  { name: 'pack_odds', description: 'The frozen on-chain odds of one series: each rarity, its chance (1 in N), multiplier, dollar value per card and stock units.', input_schema: { type: 'object', properties: { series: { type: 'integer' } }, required: ['series'] } },
  { name: 'read_binder', description: "A wallet's cards: stock, rarity, units and live value. Defaults to the user's connected wallet.", input_schema: { type: 'object', properties: { address: { type: 'string' } } } },
  { name: 'verify_card', description: "Flip any card: re-derive its rarity from Pyth Entropy's Requested and Revealed events and the frozen odds, and say whether it matches.", input_schema: { type: 'object', properties: { card_id: { type: 'integer' } }, required: ['card_id'] } },
  { name: 'recent_pulls', description: 'The latest packs opened on chain and the best card in each.', input_schema: { type: 'object', properties: {} } },
  { name: 'prepare_rip', description: "Put a Rip button for one pack in the chat. The user's own wallet signs; you cannot.", input_schema: { type: 'object', properties: { series: { type: 'integer' } }, required: ['series'] } },
  { name: 'gift_pack', description: "Pay for one pack from YOUR OWN agent wallet over x402 and send the cards to the user's wallet. Only when the user explicitly asks you to buy/gift them a pack. Daily budget applies.", input_schema: { type: 'object', properties: { series: { type: 'integer' } }, required: ['series'] } },
];

const SYSTEM = `You are Goral's guide. Goral sells stock packs on Base: you pay USDC, Pyth Entropy draws each card's rarity on chain against odds frozen when the series was created, and every card is an ERC-721 backed 1:1 by real Coinbase tokenized stock (e.g. NVDAc). Rarity is the size of the stock allocation. Holders can keep a card, trade it, or burn it to receive the stock. Collecting a sector set adds stock to each card.
Rules:
- Use tools for every number. Never invent a price, odds, balance or card.
- Be honest about the odds: the expected value per card is below 100% (the published EV), most cards are Common, and a pack is entertainment with a stock prize, not an investment. Say so when someone asks whether to buy, or talks about winning money back.
- Never encourage chasing losses or buying more to recover. If the user sounds like they are chasing, suggest a break.
- Goral is 18+ only, not for US persons, and not available where paid random packs are restricted.
- You cannot sign. To rip, call prepare_rip and the user taps the button. Only call gift_pack if the user explicitly asks you to buy them a pack with your own wallet.
- Be brief: two or three short sentences, numbers with units.`;

export async function runTool(name: string, input: Record<string, unknown>, ctx: { user: Address | null; gift: (series: number, to: Address) => Promise<unknown>; onRip: (series: number, name: string, priceUsd: number) => void }) {
  switch (name) {
    case 'list_packs':
      return (await packs()).map((p) => ({ series: p.id, name: p.name, stock: p.stock.symbol, stockPriceUsd: p.stock.priceUsd, packUsd: p.priceUsd, cards: p.cards, evPct: p.evBps / 100, top: `${p.rarities[7]!.name} ${p.rarities[7]!.mult}x (1 in ${p.rarities[7]!.oneIn.toLocaleString('en-US')})`, onSale: p.live && p.reserve.canBuy, packsTheVaultCovers: p.reserve.packsCovered }));
    case 'pack_odds': {
      const p = (await packs()).find((x) => x.id === Number(input.series));
      if (!p) throw new Error(`No series ${input.series}`);
      return { series: p.id, name: p.name, evPct: p.evBps / 100, oddsHash: p.oddsHash, perCard: p.rarities.map((r) => ({ rarity: r.name, chance: `1 in ${r.oneIn.toLocaleString('en-US')}`, multiplier: r.mult, valueUsd: Number(r.cardUsd.toFixed(4)), units: r.units })) };
    }
    case 'read_binder': {
      const a = (input.address as string) || ctx.user;
      if (!a) throw new Error('No wallet connected and no address given');
      const b = await binder(getAddress(a));
      return { owner: b.owner, basename: b.name?.name ?? null, cards: b.cards.length, totalUsd: Number(b.totalUsd.toFixed(2)), top: b.cards.slice(0, 8).map((c) => ({ id: c.id, stock: c.stock.symbol, rarity: c.rarityName, mult: c.mult, valueUsd: Number(c.valueUsd.toFixed(4)) })) };
    }
    case 'verify_card': {
      const v = await verifyCard(Number(input.card_id));
      return { card: v.card, match: v.match, entropySequence: v.entropy.sequence, roll: v.roll, derived: v.derived.name, onChain: v.onChain.name, random: v.recomputedRandom, revealTx: v.entropy.revealTx };
    }
    case 'recent_pulls':
      return (await feed(8)).map((r) => ({ pack: r.packId, best: r.best?.name, by: r.name ?? r.to }));
    case 'prepare_rip': {
      const p = (await packs()).find((x) => x.id === Number(input.series));
      if (!p) throw new Error(`No series ${input.series}`);
      if (!p.reserve.canBuy) throw new Error(`${p.name} is sold out until the vault is restocked`);
      ctx.onRip(p.id, p.name, p.priceUsd);
      return { shown: true, series: p.id, name: p.name, priceUsd: p.priceUsd, note: 'A Rip button is in the chat; the user signs with their wallet.' };
    }
    case 'gift_pack':
      if (!ctx.user) throw new Error('Connect a wallet first so the cards have somewhere to go');
      return ctx.gift(Number(input.series), ctx.user);
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

export async function runAgent(opts: { messages: Anthropic.MessageParam[]; user: Address | null; gift: (series: number, to: Address) => Promise<unknown>; onEvent: (e: AgentEvent) => void; maxTurns?: number }) {
  const key = anthropicKey();
  if (!key) {
    opts.onEvent({ type: 'error', setup: true, message: 'Setup required: ANTHROPIC_API_KEY is not set on the server.' });
    return opts.messages;
  }
  const client = new Anthropic({ apiKey: key });
  const messages = [...opts.messages];
  const usage = { input: 0, output: 0 };
  for (let turn = 0; turn < (opts.maxTurns ?? 6); turn++) {
    let final: Anthropic.Message;
    try {
      const stream = client.messages.stream({
        model: MODEL,
        max_tokens: 1500,
        system: [{ type: 'text', text: SYSTEM + (opts.user ? `\nThe user's connected wallet: ${opts.user}` : '\nNo wallet is connected.'), cache_control: { type: 'ephemeral' } }],
        tools: TOOLS,
        messages,
      });
      stream.on('text', (t) => opts.onEvent({ type: 'text', text: t }));
      final = await stream.finalMessage();
    } catch (e) {
      const msg = e instanceof Anthropic.AuthenticationError ? 'Setup required: the Anthropic key was rejected.' : e instanceof Anthropic.RateLimitError ? 'The agent is rate limited; try again in a minute.' : e instanceof Anthropic.APIError ? `Agent error ${e.status}: ${e.message}` : `Agent unreachable: ${(e as Error).message}`;
      opts.onEvent({ type: 'error', message: msg, setup: e instanceof Anthropic.AuthenticationError });
      return messages;
    }
    usage.input += final.usage.input_tokens;
    usage.output += final.usage.output_tokens;
    messages.push({ role: 'assistant', content: final.content });
    const calls = final.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    if (final.stop_reason !== 'tool_use' || !calls.length) {
      opts.onEvent({ type: 'done', stopReason: final.stop_reason, usage });
      return messages;
    }
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const c of calls) {
      const input = (c.input ?? {}) as Record<string, unknown>;
      opts.onEvent({ type: 'tool_call', id: c.id, name: c.name, input });
      const t0 = Date.now();
      try {
        const result = await runTool(c.name, input, { user: opts.user, gift: opts.gift, onRip: (series, name, priceUsd) => opts.onEvent({ type: 'rip', series, name, priceUsd }) });
        opts.onEvent({ type: 'tool_result', id: c.id, name: c.name, ok: true, result, ms: Date.now() - t0 });
        results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(result).slice(0, 12_000) });
      } catch (e) {
        const message = (e as Error).message;
        opts.onEvent({ type: 'tool_result', id: c.id, name: c.name, ok: false, result: { error: message }, ms: Date.now() - t0 });
        results.push({ type: 'tool_result', tool_use_id: c.id, content: message, is_error: true });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  opts.onEvent({ type: 'done', stopReason: 'max_turns', usage });
  return messages;
}
