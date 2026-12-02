/* Goral web: the community. Every opened pack as a post with on-chain reactions (GoralSocial), shareable as a meme card;
 * leaderboards (top pulls, top binders, most ripped, most loved) from the same events. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useState } from 'react';
import { EMOJI, RARITY_COLORS, api, plural, usd, who, type Pull } from './api.ts';
import { reactCall } from './tx.ts';
import { Empty, ErrorNote, Icon, MiniCard, Skel, Tx, useLive } from './ui.tsx';
import { MemeSheet } from './meme.tsx';
import type { Ctx } from './App.tsx';

export function PullRow({ r, ctx, big }: { r: Pull; ctx: Ctx; big?: boolean }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [mine, setMine] = useState<number | null>(r.mine);
  const [counts, setCounts] = useState(r.reactions);
  const [meme, setMeme] = useState(false);
  const react = async (i: number) => {
    if (!ctx.wallet || !ctx.health) return ctx.connect();
    setBusy(i); setErr(null);
    const next = mine === i ? 255 : i;
    try {
      await ctx.wallet.send([await reactCall(ctx.health, r.packId, next)]);
      const c = [...counts];
      if (mine != null) c[mine] = Math.max(0, c[mine]! - 1);
      if (next !== 255) c[i] = c[i]! + 1;
      setCounts(c); setMine(next === 255 ? null : i);
    } catch (e) { setErr(e); } finally { setBusy(null); }
  };
  const b = r.best;
  return (
    <article className="pull" style={big ? { padding: 16 } : undefined}>
      {b ? <MiniCard stock={b.stock} rarity={b.rarity} mult={b.mult} /> : <span className="mini-card" aria-hidden="true" />}
      <div style={{ minWidth: 0 }}>
        <div className="who">{who(r.to, r.name)} <span className="muted" style={{ fontWeight: 400 }}>pulled</span> <span style={{ color: b && b.rarity >= 2 ? RARITY_COLORS[b.rarity] : undefined }}>{b?.name} {b?.mult}× {b?.stock}</span></div>
        <div className="what">{r.series} #{r.packId}{r.gift ? ' · a gift' : ''} · {usd(r.valueAtPullUsd)} of stock from {usd(r.priceUsd)}</div>
        <div className="reacts">
          {EMOJI.map((e, i) => (
            <button key={e} className={`react ${mine === i ? 'on' : ''}`} onClick={() => void react(i)} disabled={busy != null} aria-pressed={mine === i} aria-label={`React ${e}`}>
              {busy === i ? <span className="spin" /> : e}{counts[i] ? <b>{counts[i]}</b> : null}
            </button>
          ))}
        </div>
        <ErrorNote err={err} />
      </div>
      <button className="icon-btn" style={{ background: 'var(--surface-2)', borderColor: 'var(--line)', color: 'var(--ink)' }} onClick={() => setMeme(true)} aria-label="Share this pull"><Icon.share /></button>
      {meme && <MemeSheet packId={r.packId} text={`${b?.name} ${b?.mult}× ${b?.stock}`} onClose={() => setMeme(false)} />}
    </article>
  );
}

export function SharedPull({ id, ctx }: { id: number; ctx: Ctx }) {
  const pack = useLive(() => api.packCards(id), [id], 8000);
  const data = pack.v;
  return <div className="wrap collection">
    <header className="page-head"><h1>Pack #{id}</h1><a className="btn line" href="#feed">Community feed</a></header>
    {pack.err ? <ErrorNote err={pack.err} /> : !data ? <Skel h={240} /> : !data.cards.length ?
      <Empty title={data.state === -1 ? 'Pack not found' : 'No draw to share yet'}>Open a link from a revealed pack on this deployment.</Empty> :
      <section className="panel">
        <h2>{usd(data.totalUsd)} at reveal</h2>
        <p className="muted">Opened in {ctx.health && <Tx hash={data.openTx} network={ctx.health.network} />}</p>
        {data.cards.map((card) => <a key={card.id} className="lb-row" href={`#flip/${card.id}`}>
          <span>{card.stock} #{card.id} · {card.rarityName}</span><b>Verify draw →</b>
        </a>)}
      </section>}
  </div>;
}

/** The open spot under a short leaderboard: an honest action (rip, react), never a placeholder name. */
function RankRow({ href, onClick, dark, children }: { href?: string; onClick?: () => void; dark?: boolean; children: React.ReactNode }) {
  const inner = <><span className="rank">+</span><span>{children}</span><b aria-hidden="true">→</b></>;
  return href ? <a className={`lb-row lb-open ${dark ? 'dark' : ''}`} href={href}>{inner}</a> : <button type="button" className={`lb-row lb-open ${dark ? 'dark' : ''}`} onClick={onClick}>{inner}</button>;
}

export function FeedPage({ ctx }: { ctx: Ctx }) {
  const [tab, setTab] = useState<'feed' | 'board'>('feed');
  const feed = useLive(() => api.feed(ctx.wallet?.address), [ctx.wallet?.address], 8000);
  const lb = useLive(() => api.leaderboards(), [], 15000);
  return (
    <div className="wrap">
      <header className="page-head between">
        <div><h1>Community</h1><p>Every pull on Base, reacted to on chain. Share yours as a meme card.</p></div>
        <div className="seg" role="tablist"><button className={tab === 'feed' ? 'on' : ''} onClick={() => setTab('feed')}>Feed</button><button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}>Leaderboards</button></div>
      </header>
      {tab === 'feed' ? (
        <div className="rail" style={{ maxWidth: 760 }}>
          {feed.err ? <ErrorNote err={feed.err} /> : !feed.v ? <Skel h={300} /> : feed.v.pulls.length === 0 ? <Empty art="megaphone" title="No pulls yet" action={<a className="btn accent" href="#packs">Rip the first pack</a>}>When someone opens a pack, it shows up here.</Empty> : feed.v.pulls.map((r) => <PullRow key={r.packId} r={r} ctx={ctx} big />)}
        </div>
      ) : lb.err ? <ErrorNote err={lb.err} /> : !lb.v ? <Skel h={400} /> : (
        <div className="grid2 boards" style={{ paddingBottom: 40 }}>
          <section className="panel dark">
            <span className="eyebrow">Top pulls · by multiplier</span>
            {lb.v.topPulls.length === 0 ? <p className="muted" style={{ marginTop: 10 }}>No pulls yet.</p> : (
              <div className={`podium n${Math.min(3, lb.v.topPulls.length)}`}>
                {(lb.v.topPulls.length >= 3 ? [1, 0, 2] : lb.v.topPulls.map((_, k) => k)).map((k) => { const r = lb.v!.topPulls[k]; return r ? (
                  <div key={k} className={`p ${k === 0 ? 'first' : ''}`}>
                    <div className="rank">#{k + 1}</div>
                    <div className="big" style={{ color: r.best ? RARITY_COLORS[r.best.rarity] : undefined }}>{r.best?.mult}×</div>
                    <div>{r.best?.name} {r.best?.stock}</div>
                    <div className="name">{who(r.to, r.name)}</div>
                  </div>) : <div key={k} />; })}
              </div>
            )}
            {lb.v.topPulls.length < 3 && <RankRow dark href="#packs">Rip a pack to take a spot on the podium</RankRow>}
            {lb.v.topPulls.slice(3).map((r, i) => (
              <div key={r.packId} className="lb-row" style={{ borderColor: 'var(--stage-line)' }}><span className="rank">{i + 4}</span><span>{who(r.to, r.name)} · {r.best?.name} {r.best?.stock}</span><b>{r.best?.mult}×</b></div>
            ))}
          </section>
          <section className="panel">
            <span className="eyebrow">Top binders · live Chainlink value</span>
            {lb.v.topBinders.length === 0 ? <p className="muted" style={{ marginTop: 10 }}>No cards held yet.</p> : lb.v.topBinders.map((b, i) => (
              <div key={b.owner} className="lb-row"><span className="rank">{i + 1}</span><span>{who(b.owner, b.name)} <span className="muted">· {plural(b.cards, 'card')}</span></span><b>{usd(b.valueUsd)}</b></div>
            ))}
            {lb.v.topBinders.length < 3 && <RankRow href="#packs">Rip a pack to rank by binder value</RankRow>}
          </section>
          <section className="panel">
            <span className="eyebrow">Most packs ripped</span>
            {lb.v.mostRipped.map((b, i) => <div key={b.owner} className="lb-row"><span className="rank">{i + 1}</span><span>{who(b.owner, b.name)}</span><b>{b.packs}</b></div>)}
            {lb.v.mostRipped.length < 3 && <RankRow href="#packs">Rip to rank</RankRow>}
          </section>
          <section className="panel">
            <span className="eyebrow">Most loved pulls · reactions</span>
            {lb.v.mostLoved.length === 0 ? <p className="muted" style={{ marginTop: 10 }}>No reactions yet. Be the first on the feed.</p> : lb.v.mostLoved.map((r, i) => (
              <div key={r.packId} className="lb-row"><span className="rank">{i + 1}</span><span>{who(r.to, r.name)} · {r.best?.name} {r.best?.mult}× {r.best?.stock}</span><b>{r.score} {EMOJI[r.reactions.indexOf(Math.max(...r.reactions))]}</b></div>
            ))}
            {lb.v.mostLoved.length > 0 && lb.v.mostLoved.length < 3 && <RankRow onClick={() => setTab('feed')}>React to a pull on the feed to rank it</RankRow>}
          </section>
        </div>
      )}
    </div>
  );
}
