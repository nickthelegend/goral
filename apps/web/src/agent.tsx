/* Goral web: the agent chat. Claude Haiku with every tool call visible; Rip, Sell and Gift buttons when it prepares
 * one (your wallet signs, never the agent). Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState } from 'react';
import { ATTEST, usd } from './api.ts';
import type { Ctx } from './App.tsx';

type Block =
  | { kind: 'user'; text: string } | { kind: 'text'; text: string }
  | { kind: 'tool'; id: string; name: string; input: unknown; ok?: boolean; result?: unknown; ms?: number }
  | { kind: 'rip'; series: number; name: string; priceUsd: number }
  | { kind: 'sell'; cardId: number; stock: string; quotedUsdc: number; minUsd: number }
  | { kind: 'gift'; series: number; name: string; priceUsd: number; to: string; toName: string; unlockAt: number }
  | { kind: 'error'; text: string };

const PROMPTS = ['What are the odds of a Grail in the NVIDIA pack?', "What's in my binder, and what would it sell for?", 'Gift a sealed Tesla pack to jesse.base.eth', 'Who is top of the leaderboard?'];

export function AgentPage({ ctx, onRip, onSell, onGift }: { ctx: Ctx; onRip: (series: number) => void; onSell: (cardId: number) => void; onGift: (series: number, to: string, unlockAt: number) => void }) {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  // follow the conversation: each new or growing message scrolls into view above the composer
  useEffect(() => { if (blocks.length) end.current?.scrollIntoView({ behavior: busy ? 'auto' : 'smooth', block: 'end' }); }, [blocks, busy]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setInput('');
    const msgs = [...history, { role: 'user' as const, content: text }];
    setBlocks((b) => [...b, { kind: 'user', text }]);
    let reply = '';
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...(ctx.attested ? { 'x-goral-attest': ATTEST } : {}) }, body: JSON.stringify({ messages: msgs, address: ctx.wallet?.address ?? null }) });
      if (!r.ok || !r.body) throw new Error(`Agent HTTP ${r.status}`);
      const rd = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() ?? '';
        for (const p of parts) {
          const data = p.split('\n').find((l) => l.startsWith('data:'))?.slice(5).trim();
          if (!data) continue;
          const e = JSON.parse(data);
          setBlocks((b) => {
            const n = [...b];
            if (e.type === 'text') {
              reply += e.text;
              const last = n[n.length - 1];
              if (last?.kind === 'text') n[n.length - 1] = { kind: 'text', text: last.text + e.text };
              else n.push({ kind: 'text', text: e.text });
            } else if (e.type === 'tool_call') n.push({ kind: 'tool', id: e.id, name: e.name, input: e.input });
            else if (e.type === 'tool_result') {
              const i = n.findIndex((x) => x.kind === 'tool' && x.id === e.id);
              if (i >= 0) n[i] = { ...(n[i] as Extract<Block, { kind: 'tool' }>), ok: e.ok, result: e.result, ms: e.ms };
            } else if (e.type === 'rip' || e.type === 'sell' || e.type === 'gift') n.push({ kind: e.type, ...e });
            else if (e.type === 'error') n.push({ kind: 'error', text: e.message });
            return n;
          });
        }
      }
      setHistory([...msgs, { role: 'assistant', content: reply || '(used tools)' }]);
    } catch (e) {
      setBlocks((b) => [...b, { kind: 'error', text: (e as Error).message }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap" style={{ maxWidth: 820 }}>
      <header className="page-head">
        <span className="eyebrow">Goral agent · Claude Haiku</span>
        <h1>Ask before you rip.</h1>
        <p>It reads packs, odds, binders, gifts and the leaderboard from Base, checks any card's VRF proof, and puts a Rip, Sell or Gift button here for your wallet to sign. Every tool call is shown.</p>
      </header>
      <div className="chat" aria-live="polite">
        {blocks.length === 0 && <div className="chips">{PROMPTS.map((p) => <button key={p} className="chip-btn" onClick={() => void send(p)}>{p}</button>)}</div>}
        {blocks.map((b, i) => {
          if (b.kind === 'user') return <div key={i} className="msg me">{b.text}</div>;
          if (b.kind === 'text') return <div key={i} className="msg bot">{md(b.text)}</div>;
          if (b.kind === 'error') return <p key={i} className={`note ${/setup/i.test(b.text) ? 'setup' : 'bad'}`}>{b.text}</p>;
          if (b.kind === 'rip') return <div key={i} className="offer"><span>{b.name} · {usd(b.priceUsd)}</span><button className="btn accent sm" onClick={() => onRip(b.series)}>Rip it</button></div>;
          if (b.kind === 'sell') return <div key={i} className="offer"><span>Sell card #{b.cardId} ({b.stock}) · quoted {usd(b.quotedUsdc, 4)}, at least {usd(b.minUsd, 4)}</span><button className="btn accent sm" onClick={() => onSell(b.cardId)}>Review sale</button></div>;
          if (b.kind === 'gift') return <div key={i} className="offer"><span>Sealed {b.name} for {b.toName}{b.unlockAt ? `, unlocks ${new Date(b.unlockAt * 1000).toLocaleDateString()}` : ''} · {usd(b.priceUsd)}</span><button className="btn accent sm" onClick={() => onGift(b.series, b.to, b.unlockAt)}>Send gift</button></div>;
          return (
            <details key={i} className="toolcall">
              <summary><b>{b.name}</b> {JSON.stringify(b.input)} · {b.ok == null ? 'running…' : `${b.ok ? '✓' : '✗'} ${b.ms} ms`}</summary>
              {b.result != null && <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{JSON.stringify(b.result, null, 2).slice(0, 2400)}</pre>}
            </details>
          );
        })}
        <div ref={end} className="chat-end" aria-hidden="true" />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <label htmlFor="ask" className="sr">Message</label>
        <input id="ask" className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about odds, your binder, a gift…" autoComplete="off" />
        <button className="btn accent" disabled={busy || !input.trim()}>{busy ? <span className="spin" /> : 'Send'}</button>
      </form>
    </div>
  );
}

/** The guide's replies use a little Markdown: **bold** and "- " bullets. Rendered as elements, never as HTML. */
function md(t: string) {
  const inline = (l: string, k: number) => l.split(/(\*\*[^*]+\*\*)/g).map((p, j) => (/^\*\*[^*]+\*\*$/.test(p) ? <b key={`${k}-${j}`}>{p.slice(2, -2)}</b> : p));
  return t.split('\n').map((l, k) => (/^\s*[-*] /.test(l) ? <span key={k} className="md-li">{inline(l.replace(/^\s*[-*] /, ''), k)}</span> : <span key={k}>{inline(l, k)}{'\n'}</span>));
}
