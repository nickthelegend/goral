/* Goral web: the agent chat. Claude Haiku with every tool call visible; a Rip button when it prepares a pack.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useEffect, useRef, useState } from 'react';
import { ATTEST } from './api.ts';

type Block = { kind: 'user'; text: string } | { kind: 'text'; text: string } | { kind: 'tool'; id: string; name: string; input: unknown; ok?: boolean; result?: unknown; ms?: number } | { kind: 'rip'; series: number; name: string; priceUsd: number } | { kind: 'error'; text: string };

const PROMPTS = ['What are the odds of a Grail in the NVIDIA pack?', "What's in my binder?", 'Verify card #1', 'Rip a Tesla pack for me'];

export function Agent({ address, onRip, attested }: { address: string | null; onRip: (series: number) => void; attested: boolean }) {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [blocks]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setInput('');
    const msgs = [...history, { role: 'user' as const, content: text }];
    setBlocks((b) => [...b, { kind: 'user', text }]);
    let reply = '';
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...(attested ? { 'x-goral-attest': ATTEST } : {}) }, body: JSON.stringify({ messages: msgs, address }) });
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
            } else if (e.type === 'rip') n.push({ kind: 'rip', series: e.series, name: e.name, priceUsd: e.priceUsd });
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
    <div className="page agent-page">
      <section className="agent-head">
        <span className="eyebrow">Goral agent · Claude Haiku</span>
        <h1>Ask before you rip.</h1>
        <p>It reads packs, odds and binders from Base, verifies cards from Pyth Entropy's events, and puts a Rip button here when you ask. Every tool call is shown.</p>
      </section>
      <div className="chat" aria-live="polite">
        {blocks.length === 0 && (
          <div className="prompts">
            {PROMPTS.map((p) => <button key={p} className="chip-btn" onClick={() => send(p)}>{p}</button>)}
          </div>
        )}
        {blocks.map((b, i) => {
          if (b.kind === 'user') return <div key={i} className="msg user">{b.text}</div>;
          if (b.kind === 'text') return <div key={i} className="msg bot">{b.text}</div>;
          if (b.kind !== 'tool' && b.kind !== 'rip' && b.kind !== 'error') return null;
          if (b.kind === 'error') return <div key={i} className={`note ${/setup/i.test(b.text) ? 'setup' : 'err'}`}>{b.text}</div>;
          if (b.kind === 'rip') return <div key={i} className="rip-offer"><span>{b.name} · ${b.priceUsd.toFixed(2)}</span><button className="btn small" onClick={() => onRip(b.series)}>Rip it</button></div>;
          return (
            <details key={i} className={`tool ${b.ok === false ? 'bad' : b.ok ? 'ok' : 'run'}`}>
              <summary><span className="tname">{b.name}</span><span className="targs">{JSON.stringify(b.input)}</span><span className="tms">{b.ok == null ? 'running…' : `${b.ms} ms`}</span></summary>
              {b.result != null && <pre>{JSON.stringify(b.result, null, 2).slice(0, 2400)}</pre>}
            </details>
          );
        })}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(input); }}>
        <label htmlFor="ask" className="sr">Message</label>
        <input id="ask" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about odds, your binder, a card…" autoComplete="off" />
        <button className="btn" disabled={busy || !input.trim()}>{busy ? '…' : 'Send'}</button>
      </form>
    </div>
  );
}
