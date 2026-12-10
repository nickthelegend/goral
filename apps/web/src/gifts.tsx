/* Goral web: gifts (taken from Noren's Gifts tab). A sealed pack for a Basename, optionally locked until a date; cards
 * sent time-locked; the inbox as stacked envelopes; and Secret Santa circles dealt by Chainlink VRF.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { api, plural, short, until, usd, who, type GiftPack, type Pack } from './api.ts';
import { cancelCardGiftCall, claimCardCall, createCircleCall, drawCircleCall, giftPackCalls, joinCircleCalls, packIdOf, reclaimGiftCall } from './tx.ts';
import { Empty, ErrorNote, Icon, PackArt, Skel, Tx, useLive } from './ui.tsx';
import type { Ctx } from './App.tsx';

export function GiftsPage({ ctx, onRipGift }: { ctx: Ctx; onRipGift: (g: GiftPack) => void }) {
  const [tab, setTab] = useState<'inbox' | 'send' | 'santa'>('inbox');
  const gifts = useLive(() => (ctx.wallet ? api.gifts(ctx.wallet.address) : Promise.resolve(null)), [ctx.wallet?.address], 8000);
  return (
    <div className="wrap">
      <header className="page-head between">
        <div><h1>Gifts</h1><p>Give someone real stock in a sealed pack. Lock it until their birthday, or run a Secret Santa where Chainlink VRF picks who gets whose.</p></div>
        <div className="seg" role="tablist">
          <button className={tab === 'inbox' ? 'on' : ''} onClick={() => setTab('inbox')}>Inbox{gifts.v && gifts.v.sealedPacks.length + gifts.v.cardsIn.length ? ` · ${gifts.v.sealedPacks.length + gifts.v.cardsIn.length}` : ''}</button>
          <button className={tab === 'send' ? 'on' : ''} onClick={() => setTab('send')}>Send</button>
          <button className={tab === 'santa' ? 'on' : ''} onClick={() => setTab('santa')}>Secret Santa</button>
        </div>
      </header>
      {tab === 'inbox' && <Inbox ctx={ctx} gifts={gifts} onRipGift={onRipGift} />}
      {tab === 'send' && <Send ctx={ctx} onSent={() => gifts.reload()} />}
      {tab === 'santa' && <Santa ctx={ctx} onRipGift={onRipGift} />}
    </div>
  );
}

function Inbox({ ctx, gifts, onRipGift }: { ctx: Ctx; gifts: ReturnType<typeof useLive<Awaited<ReturnType<typeof api.gifts>> | null>>; onRipGift: (g: GiftPack) => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string } | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const reduce = useReducedMotion();
  const unwrap = (p: GiftPack) => { setOpening(p.packId); setTimeout(() => { setOpening(null); onRipGift(p); }, reduce ? 0 : 1100); };
  if (!ctx.wallet) return <Empty art="gift" title="Connect to see gifts for you" action={<button className="btn accent" onClick={ctx.connect}>Connect a wallet</button>} />;
  if (gifts.err) return <ErrorNote err={gifts.err} />;
  const g = gifts.v;
  if (!g) return <Skel h={300} />;
  const h = ctx.health!;
  const act = async (f: () => Promise<{ text: string; tx: string }>) => { try { setMsg({ ok: true, ...(await f()) }); gifts.reload(); ctx.refresh(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  const now = Date.now() / 1000;
  return (
    <div className="grid2" style={{ alignItems: 'start', paddingBottom: 40 }}>
      <section>
        <h3 style={{ marginBottom: 14 }}>For you</h3>
        {msg && <p className={`note ${msg.ok ? 'ok' : 'bad'}`} style={{ marginBottom: 12 }}>{msg.text} {msg.tx && <Tx hash={msg.tx} network={h.network} />}</p>}
        {g.sealedPacks.length + g.cardsIn.length === 0 ? <Empty title="Nothing waiting" art="gift">When someone sends you a sealed pack or a card, it lands here.</Empty> : (
          <div className="stack">
            {g.sealedPacks.map((p, i) => (
              <div key={p.packId} className={`envelope c${i % 4} has-box`}>
                <GiftWrap stock={stockOf(ctx, p.seriesId)} state={opening === p.packId ? 'unwrapping' : 'wrapped'} small />
                <div className="between">
                  <div><span className="eyebrow">{p.viaCircle ? 'Secret Santa' : 'Sealed pack'} · #{p.packId}</span><h3 style={{ marginTop: 4 }}>{p.series}</h3><div className="when">from {p.viaCircle ? 'your Secret Santa' : who(p.from, p.fromName)} · {p.unlocked ? 'ready to rip' : `unlocks ${until(p.unlockAt)}`}</div></div>
                  {!p.unlocked && <Icon.lock className="" />}
                </div>
                <button className="btn accent" disabled={!p.unlocked || p.state !== 0} onClick={() => unwrap(p)}>{p.state === 1 ? 'Drawing…' : p.unlocked ? (opening === p.packId ? 'Unwrapping…' : 'Rip it') : 'Locked'}</button>
              </div>
            ))}
            {g.cardsIn.map((x, i) => (
              <div key={x.cardId} className={`envelope c${(i + 2) % 4}`}>
                <span className="eyebrow">Card · #{x.cardId}</span>
                <h3 style={{ marginTop: 4 }}>{x.card.stock.key} {x.card.rarityName} {x.card.mult}×</h3>
                <div className="when">from {short(x.from)} · {usd(x.card.valueUsd)} of {x.card.stock.symbol} · {x.unlocked ? 'ready' : `unlocks ${until(x.unlockAt)}`}</div>
                <button className="btn accent" disabled={!x.unlocked} onClick={() => void act(async () => { const rs = await ctx.wallet!.send([await claimCardCall(h, x.cardId)]); return { text: `Card #${x.cardId} is in your binder.`, tx: rs[0]!.transactionHash }; })}>Claim</button>
              </div>
            ))}
          </div>
        )}
      </section>
      <section>
        <h3 style={{ marginBottom: 14 }}>Sent</h3>
        {g.sentPacks.length + g.cardsOut.length === 0 ? <Empty title="Nothing sent yet">Send a sealed pack from the Send tab.</Empty> : (
          <div className="panel" style={{ padding: 6 }}>
            {g.sentPacks.map((p) => (
              <div key={p.packId} className="lb-row" style={{ gridTemplateColumns: '1fr auto' }}>
                <span>{p.series} → {who(p.to, p.toName)} <span className="muted">· {['sealed', 'drawing', 'ripped', 'refunded'][p.state]}{p.state === 0 && !p.unlocked ? `, unlocks ${until(p.unlockAt)}` : ''}</span></span>
                {p.state === 0 && p.unlockAt + 60 * 86400 < now && <button className="btn line sm" onClick={() => void act(async () => { const rs = await ctx.wallet!.send([await reclaimGiftCall(h, p.packId)]); return { text: `Pack #${p.packId} reclaimed: the USDC is back.`, tx: rs[0]!.transactionHash }; })}>Reclaim</button>}
              </div>
            ))}
            {g.cardsOut.map((x) => (
              <div key={x.cardId} className="lb-row" style={{ gridTemplateColumns: '1fr auto' }}>
                <span>Card #{x.cardId} → {short(x.to)} <span className="muted">· {x.state}</span></span>
                {x.state === 'pending' && x.unlockAt > now && <button className="btn line sm" onClick={() => void act(async () => { const rs = await ctx.wallet!.send([await cancelCardGiftCall(h, x.cardId)]); return { text: `Card #${x.cardId} is back in your binder.`, tx: rs[0]!.transactionHash }; })}>Take back</button>}
              </div>
            ))}
          </div>
        )}
        <p className="fine" style={{ marginTop: 12 }}>A sealed gift nobody rips can be reclaimed by its giver 60 days after it unlocks; every cent comes back.</p>
      </section>
    </div>
  );
}

/** The next Christmas morning (9:00 local), as a datetime-local value. */
function christmas() {
  const now = new Date();
  let d = new Date(now.getFullYear(), 11, 25, 9, 0);
  if (d <= now) d = new Date(now.getFullYear() + 1, 11, 25, 9, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function Send({ ctx, onSent }: { ctx: Ctx; onSent: () => void }) {
  const packs = (ctx.packs ?? []).filter((p) => !p.holdersOnly);
  const [series, setSeries] = useState<Pack | null>(packs[0] ?? null);
  const [to, setTo] = useState('');
  const [resolved, setResolved] = useState<string | null>(null);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);
  if (!ctx.wallet) return <Empty art="gift" title="Connect to send a gift" action={<button className="btn accent" onClick={ctx.connect}>Connect a wallet</button>} />;
  const look = async () => {
    setResolved(null); setErr(null);
    if (/^0x[0-9a-fA-F]{40}$/.test(to)) return setResolved(to);
    try { setResolved((await api.resolve(to)).address); } catch (e) { setErr(e); }
  };
  const send = async () => {
    setBusy(true); setErr(null);
    document.querySelector('.giftwrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try {
      if (!(await ctx.needAttest())) throw new Error('Confirm the statement first');
      const addr = resolved ?? (/^0x[0-9a-fA-F]{40}$/.test(to) ? to : (await api.resolve(to)).address);
      const unlock = when ? Math.floor(new Date(when).getTime() / 1000) : 0;
      const rs = await ctx.wallet!.send(await giftPackCalls(ctx.health!, ctx.wallet!, series!.id, series!.priceUsd, addr, unlock));
      setDone(rs[rs.length - 1]!.transactionHash);
      // a note the giver can pass on: which pack, when it opens, and where they open it (only facts from the receipt)
      const pid = packIdOf(rs);
      const opens = unlock ? ` It opens ${new Date(unlock * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.` : '';
      setNote(`I sent you a sealed ${series!.stock.name} pack on Goral${pid != null ? ` (pack #${pid})` : ''}: five cards, each holding real ${series!.stock.symbol}.${opens} Connect ${to} and open it: ${location.origin}/#gifts`);
      setTold(null);
      onSent();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="grid2" style={{ alignItems: 'start', paddingBottom: 40 }}>
      <div className="panel" style={{ display: 'grid', gap: 14 }}>
        <div className="field"><label>Pack</label>
          <div className="row">{packs.map((p) => <button key={p.id} className={`btn sm ${series?.id === p.id ? 'accent' : 'line'}`} aria-pressed={series?.id === p.id} onClick={() => setSeries(p)}>{p.name} · {usd(p.priceUsd)}</button>)}</div>
        </div>
        <div className="field"><label htmlFor="to">To</label>
          <div className="row" style={{ flexWrap: 'nowrap' }}><input id="to" className="input" placeholder="a Basename (jesse.base.eth) or 0x…" value={to} onChange={(e) => { setTo(e.target.value); setResolved(null); }} onBlur={() => to && void look()} /></div>
          {resolved && <span className="fine">→ {resolved}</span>}
        </div>
        <div className="field"><label htmlFor="when">Unlocks</label>
          <div className="quick-chips" role="group" aria-label="Unlock presets">
            <button type="button" className={`chip-btn ${!when ? 'on' : ''}`} aria-pressed={!when} onClick={() => setWhen('')}>Now</button>
            <button type="button" className="chip-btn" onClick={() => { const el = document.getElementById('when') as HTMLInputElement | null; el?.focus(); try { el?.showPicker(); } catch { /* picker needs a gesture in some browsers */ } }}>Their birthday</button>
            <button type="button" className={`chip-btn ${when === christmas() ? 'on' : ''}`} aria-pressed={when === christmas()} onClick={() => setWhen(christmas())}>Dec 25</button>
          </div>
          <input id="when" className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <span className="fine">{when ? `Sealed until ${new Date(when).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}, your time. Only they can rip it then.` : 'Empty: they can rip it as soon as it lands. Pick a date to seal it until then.'}</span></div>
        <button className="btn accent lg" disabled={!series || !to || busy} onClick={() => void send()}>{busy ? <span className="spin" /> : null}Send a sealed {series?.stock.name ?? ''} pack · {usd(series?.priceUsd)}</button>
        <ErrorNote err={err} />
        {done && <p className="note ok">Sent. It's in their inbox; you'll see it under Sent. <Tx hash={done} network={ctx.health!.network} /></p>}
        {done && note && (
          <button type="button" className="btn line" onClick={async () => {
            try {
              if (navigator.share) { await navigator.share({ title: 'A sealed Goral pack', text: note }); setTold('Shared'); }
              else { await navigator.clipboard.writeText(note); setTold('Note copied'); }
            } catch { /* the share sheet was dismissed */ }
          }}>{told ?? 'Tell them'}</button>
        )}
      </div>
      <div className="panel dark">
        <GiftWrap stock={series?.stock.key ?? 'NVDA'} state={done ? 'wrapped' : busy ? 'wrapping' : 'open'} tag={done || busy ? `To ${to}${when ? ` · opens ${new Date(when).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}` : undefined} />
        <span className="eyebrow" style={{ marginTop: 18 }}>How a sealed pack works</span>
        <ul style={{ margin: '12px 0 0', paddingLeft: 18, color: 'var(--on-stage-2)', lineHeight: 1.8 }}>
          <li>You pay now; the stock it might hold is locked in the vault now.</li>
          <li>Only they can rip it, and only after it unlocks. VRF draws when they rip.</li>
          <li>The cards are theirs: real {series?.stock.symbol ?? 'stock'} they can hold, sell or burn.</li>
          <li>Never ripped? 60 days after it unlocks you can reclaim every cent.</li>
        </ul>
      </div>
    </div>
  );
}

function Santa({ ctx, onRipGift }: { ctx: Ctx; onRipGift: (g: GiftPack) => void }) {
  const circles = useLive(() => api.circles(), [], 8000);
  const packs = (ctx.packs ?? []).filter((p) => !p.holdersOnly);
  const [name, setName] = useState('');
  const [series, setSeries] = useState(packs[0]?.id ?? 0);
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const h = ctx.health;
  const run = async (key: string, f: () => Promise<unknown>) => { setBusy(key); setErr(null); try { await f(); circles.reload(); ctx.refresh(); } catch (e) { setErr(e); } finally { setBusy(null); } };
  const me = ctx.wallet?.address.toLowerCase();
  return (
    <div className="grid2" style={{ alignItems: 'start', paddingBottom: 40 }}>
      <section>
        {circles.err ? <ErrorNote err={circles.err} /> : !circles.v ? <Skel h={240} /> : circles.v.length === 0 ? <Empty title="No circles yet">Start one: everyone chips in one pack, VRF deals them so nobody gets their own.</Empty> : (
          <div className="rail">
            {[...circles.v].reverse().map((c) => {
              const mine = me && c.members.some((m) => m.toLowerCase() === me);
              const myIdx = c.dealt?.receivers.findIndex((r) => r.toLowerCase() === me) ?? -1;
              return (
                <article key={c.id} className="panel">
                  <div className="between"><div><span className="eyebrow">{['Joining', 'Dealing', 'Dealt', 'Cancelled'][c.state]} · {c.series} · {usd(c.priceUsd)} each</span><h3 style={{ marginTop: 4 }}>{c.name}</h3></div><span className="pill">{c.members.length}/20</span></div>
                  <p className="muted" style={{ marginTop: 6, fontSize: 14 }}>{c.state === 0 ? (c.joinOpen ? `Joining closes ${until(c.joinUntil)}.` : 'Joining closed: anyone can start the deal.') : c.state === 2 ? 'Chainlink VRF dealt one cycle through everyone.' : c.state === 3 ? 'Fewer than three joined; everyone was refunded.' : 'Waiting for Chainlink VRF.'}</p>
                  <div className="row" style={{ marginTop: 12 }}>
                    {c.joinOpen && !mine && <button className="btn accent sm" disabled={!!busy || !ctx.wallet} onClick={() => void run(`j${c.id}`, async () => { if (!(await ctx.needAttest())) throw new Error('Confirm the statement first'); await ctx.wallet!.send(await joinCircleCalls(h!, ctx.wallet!, c.id, c.priceUsd)); })}>{busy === `j${c.id}` ? <span className="spin" /> : null}Join · {usd(c.priceUsd)}</button>}
                    {c.state === 0 && !c.joinOpen && <button className="btn sm" disabled={!!busy || !ctx.wallet} onClick={() => void run(`d${c.id}`, async () => ctx.wallet!.send([await drawCircleCall(h!, c.id)]))}>{busy === `d${c.id}` ? <span className="spin" /> : null}Deal the packs</button>}
                    {myIdx >= 0 && c.dealt && <button className="btn accent sm" onClick={() => onRipGift({ packId: c.dealt!.packIds[myIdx]!, series: c.series, seriesId: c.seriesId, from: '', fromName: null, to: me!, toName: null, unlockAt: 0, unlocked: true, state: 0, boughtTx: '', viaCircle: true })}>Rip your Santa pack</button>}
                    {mine && c.state === 0 && <span className="pill ok">You're in</span>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <ErrorNote err={err} />
      </section>
      <aside className="panel" style={{ display: 'grid', gap: 12 }}>
        <h3>Start a circle</h3>
        <div className="field"><label htmlFor="cn">Name</label><input id="cn" className="input" maxLength={40} placeholder="Desk 4 Santa" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label>Pack everyone chips in</label><div className="row">{packs.map((p) => <button key={p.id} className={`btn sm ${series === p.id ? 'accent' : 'line'}`} aria-pressed={series === p.id} onClick={() => setSeries(p.id)}>{p.name}</button>)}</div></div>
        <div className="field"><label htmlFor="ch">Joining stays open for</label><select id="ch" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>{[1, 24, 72, 168].map((x) => <option key={x} value={x}>{x < 24 ? plural(x, 'hour') : plural(x / 24, 'day')}</option>)}</select></div>
        <button className="btn accent" disabled={!name || !ctx.wallet || !!busy} onClick={() => void run('c', async () => ctx.wallet!.send([await createCircleCall(h!, series, Math.floor(Date.now() / 1000) + hours * 3600, name)]))}>{busy === 'c' ? <span className="spin" /> : null}Create circle</button>
        <p className="fine">Three to twenty people. Each joins by paying for one sealed pack (its stock is locked when they join). When joining closes, Chainlink VRF picks one cycle through everyone (Sattolo's shuffle), so nobody gets their own. Fewer than three: everyone is refunded.</p>
      </aside>
    </div>
  );
}

const stockOf = (ctx: Ctx, seriesId: number) => ctx.packs?.find((p) => p.id === seriesId)?.stock.key ?? 'NVDA';

/** The pack in gift paper: paper rises over it and the ribbon ties while the gift is sent; on opening the ribbon slides
 * off and the paper drops. Static under reduced motion. */
function GiftWrap({ stock, state, tag, small }: { stock: string; state: 'open' | 'wrapping' | 'wrapped' | 'unwrapping'; tag?: string; small?: boolean }) {
  const reduce = useReducedMotion();
  const covered = state === 'wrapping' || state === 'wrapped';
  const d = reduce ? 0 : 1;
  const ease = [0.2, 0.7, 0.2, 1] as const;
  return (
    <div className={`giftwrap ${small ? 'small' : ''}`} aria-hidden="true">
      <PackArt stock={stock} />
      <motion.div className="gw-paper" initial={false} animate={{ clipPath: covered ? 'inset(0% 0 0 0 round 18px)' : 'inset(100% 0 0 0 round 18px)' }} transition={{ duration: 0.7 * d, ease }} />
      <motion.span className="gw-ribbon v" initial={false} animate={{ scaleY: covered ? 1 : 0, opacity: state === 'unwrapping' ? 0 : 1, y: state === 'unwrapping' ? 40 : 0 }} transition={{ duration: 0.45 * d, delay: covered ? 0.55 * d : 0, ease }} />
      <motion.span className="gw-ribbon h" initial={false} animate={{ scaleX: covered ? 1 : 0, opacity: state === 'unwrapping' ? 0 : 1, x: state === 'unwrapping' ? -40 : 0 }} transition={{ duration: 0.45 * d, delay: covered ? 0.75 * d : 0, ease }} />
      <motion.span className="gw-bow" initial={false} animate={{ scale: covered ? 1 : 0, rotate: covered ? 0 : -40, y: state === 'unwrapping' ? -60 : 0, opacity: state === 'unwrapping' ? 0 : 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14, delay: covered ? 1.0 * d : 0 }}><i /><i /></motion.span>
      {tag && covered && <motion.span className="gw-tag" initial={{ opacity: 0, rotate: -8, y: 10 }} animate={{ opacity: 1, rotate: -4, y: 0 }} transition={{ delay: 1.2 * d }}>{tag}</motion.span>}
    </div>
  );
}
