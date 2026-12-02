/* Goral web: clubs. A club is a group of wallets with one shared binder. A holders' club only admits wallets that hold
 * a card of its stock, and anyone can drop a member who sold out; holding also unlocks the holders-only packs.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useState } from 'react';
import { api, plural, short, usd, who } from './api.ts';
import { createClubCall, dropNonHolderCall, joinClubCall, leaveClubCall } from './tx.ts';
import { CardView, Empty, ErrorNote, Skel, Tx, useLive } from './ui.tsx';
import type { Ctx } from './App.tsx';

const GATES = ['', 'NVDA', 'TSLA', 'SPCX', 'AAPL'];

export function ClubsPage({ ctx, id }: { ctx: Ctx; id?: number }) {
  if (id != null) return <ClubDetail ctx={ctx} id={id} />;
  return <ClubList ctx={ctx} />;
}

function ClubList({ ctx }: { ctx: Ctx }) {
  const clubs = useLive(() => api.clubs(), [], 10000);
  const [name, setName] = useState('');
  const [motto, setMotto] = useState('');
  const [gate, setGate] = useState(0);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const create = async () => {
    setBusy(true); setErr(null);
    try { await ctx.wallet!.send([await createClubCall(ctx.health!, name, motto, open, gate)]); setName(''); setMotto(''); clubs.reload(); } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <div className="wrap">
      <header className="page-head"><h1>Clubs</h1><p>Collect together. A club shares one binder and one ranking; a holders' club admits only wallets that hold its stock, and holding unlocks holders-only packs.</p></header>
      <div className="layout-rail" style={{ paddingBottom: 40 }}>
        <div>
          {clubs.err ? <ErrorNote err={clubs.err} /> : !clubs.v ? <Skel h={240} /> : clubs.v.length === 0 ? <Empty art="megaphone" title="No clubs yet">Start the first one.</Empty> : (
            <div className="grid2">
              {clubs.v.map((c) => (
                <a key={c.id} href={`#club/${c.id}`} className="panel" style={{ display: 'block' }}>
                  <div className="between"><h3>{c.name}</h3>{c.gate ? <span className="pill accent">{c.gate} holders</span> : <span className="pill">{c.open ? 'Open' : 'Invite only'}</span>}</div>
                  <p className="muted" style={{ marginTop: 6, fontSize: 14 }}>{c.motto || '—'}</p>
                  <div className="row" style={{ marginTop: 12, fontSize: 13.5 }}><b>{usd(c.valueUsd)}</b><span className="muted">{plural(c.members, 'member')} · {plural(c.cards, 'card')}</span></div>
                </a>
              ))}
            </div>
          )}
        </div>
        <aside className="panel" style={{ display: 'grid', gap: 12 }}>
          <h3>Start a club</h3>
          <div className="field"><label htmlFor="n">Name</label><input id="n" className="input" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} placeholder="Green candles only" /></div>
          <div className="field"><label htmlFor="m">Motto</label><input id="m" className="input" maxLength={80} value={motto} onChange={(e) => setMotto(e.target.value)} placeholder="We rip on Fridays" /></div>
          <div className="field"><label>Who can join</label>
            <div className="row">{GATES.map((g, i) => <button key={g || 'any'} className={`btn sm ${gate === i ? 'accent' : 'line'}`} onClick={() => setGate(i)}>{g ? `${g} holders` : 'Anyone'}</button>)}</div>
          </div>
          {gate === 0 && <label className="row" style={{ fontSize: 14 }}><input type="checkbox" checked={!open} onChange={(e) => setOpen(!e.target.checked)} /> Invite only</label>}
          <button className="btn accent" disabled={!ctx.wallet || !name || busy} onClick={() => void create()}>{busy ? <span className="spin" /> : null}Create club</button>
          {!ctx.wallet && <button className="btn line" onClick={ctx.connect}>Connect a wallet</button>}
          <ErrorNote err={err} />
        </aside>
      </div>
    </div>
  );
}

/** Shares the club's link (the system share sheet where there is one, else the clipboard). Returns the button's new label. */
async function invite(name: string, id: number): Promise<string> {
  const url = `${location.origin}/#club/${id}`;
  try {
    if (navigator.share) { await navigator.share({ title: `${name} on Goral`, text: `Join ${name}, a Goral club: we rip stock packs together.`, url }); return 'Shared'; }
    await navigator.clipboard.writeText(url);
    return 'Link copied';
  } catch { return 'Invite friends'; }
}

function ClubDetail({ ctx, id }: { ctx: Ctx; id: number }) {
  const c = useLive(() => api.club(id), [id], 10000);
  const [busy, setBusy] = useState<string | null>(null);
  const [invited, setInvited] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string } | null>(null);
  const run = async (k: string, f: () => Promise<{ text: string; tx: string }>) => { setBusy(k); try { setMsg({ ok: true, ...(await f()) }); c.reload(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(null); } };
  if (c.err) return <div className="wrap" style={{ paddingTop: 40 }}><ErrorNote err={c.err} /></div>;
  if (!c.v) return <div className="wrap" style={{ paddingTop: 40 }}><Skel h={400} /></div>;
  const club = c.v;
  const perk = club.gate ? ctx.packs?.find((p) => p.holdersOnly === club.gate) : undefined;
  const me = ctx.wallet?.address.toLowerCase();
  const isMember = !!me && club.members.some((m) => m.address.toLowerCase() === me);
  const holds = club.gate ? (ctx.binder?.cards ?? []).some((x) => x.stock.key === club.gate) : true;
  const h = ctx.health!;
  const inviteBtn = (cls: string) => <button className={cls} onClick={() => void invite(club.name, id).then(setInvited)}>{invited ?? 'Invite friends'}</button>;
  return (
    <div className="wrap">
      <header className="page-head between">
        <div><a className="link" href="#clubs">← Clubs</a><h1 style={{ marginTop: 8 }}>{club.name}</h1><p>{club.motto}</p>
          <div className="row" style={{ marginTop: 10 }}>{club.gate ? <span className="pill accent">{club.gate} holders only</span> : <span className="pill">{club.open ? 'Open' : 'Invite only'}</span>}<span className="pill">{plural(club.members.length, 'member')}</span><span className="pill">{usd(club.totalUsd)} in the shared binder</span></div>
        </div>
        <div className="row">
          {!isMember && <button className="btn accent" disabled={!ctx.wallet || !holds || !!busy} onClick={() => void run('j', async () => { const rs = await ctx.wallet!.send([await joinClubCall(h, id)]); return { text: `You joined ${club.name}.`, tx: rs[0]!.transactionHash }; })}>{busy === 'j' ? <span className="spin" /> : null}{holds ? 'Join' : `Hold a ${club.gate} card to join`}</button>}
          {isMember && inviteBtn('btn accent')}
          {isMember && <button className="btn line" disabled={!!busy} onClick={() => void run('l', async () => { const rs = await ctx.wallet!.send([await leaveClubCall(h, id)]); return { text: `You left ${club.name}.`, tx: rs[0]!.transactionHash }; })}>Leave</button>}
          {perk && <a className="btn line" href={`#packs/${perk.id}`}>{perk.name} pack</a>}
        </div>
      </header>
      {msg && <p className={`note ${msg.ok ? 'ok' : 'bad'}`} style={{ marginBottom: 14 }}>{msg.text} {msg.tx && <Tx hash={msg.tx} network={h.network} />}</p>}
      <div className="layout-rail club-detail" style={{ paddingBottom: 40 }}>
        <section>
          <h3 style={{ marginBottom: 12 }}>Shared binder</h3>
          {club.binder.length === 0 ? <Empty art="card" title="No cards in the club yet" action={isMember ? <a className="btn accent" href="#packs">Rip a pack to fill it</a> : undefined}>Every member's cards show up here together, valued live. {isMember ? 'Yours land here the moment you rip.' : 'Join, then rip, and yours land here.'}</Empty> : (
            <div className="binder-grid">{club.binder.slice(0, 48).map((x) => <div key={x.id}><CardView c={{ id: x.id, stock: x.stock.key, rarity: x.rarity, rarityName: x.rarityName, mult: x.mult, valueUsd: x.valueUsd }} /><div className="card-meta"><span>{short(x.owner)}</span><span>#{x.id}</span></div></div>)}</div>
          )}
        </section>
        <aside className="panel">
          <span className="eyebrow">Members · ranked by binder value</span>
          {club.members.map((m, i) => (
            <div key={m.address} className="lb-row">
              <span className="rank">{i + 1}</span>
              <span>{who(m.address, m.name)} <span className="muted">· {plural(m.cards, 'card')}</span>{!m.eligible && <span className="pill bad" style={{ marginLeft: 6 }}>sold out</span>}</span>
              {m.eligible ? <b>{usd(m.valueUsd)}</b> : <button className="btn line sm" disabled={!ctx.wallet || !!busy} onClick={() => void run(`x${m.address}`, async () => { const rs = await ctx.wallet!.send([await dropNonHolderCall(h, id, m.address)]); return { text: `${who(m.address, m.name)} no longer holds ${club.gate} and was dropped.`, tx: rs[0]!.transactionHash }; })}>Drop</button>}
            </div>
          ))}
          {isMember && club.members.length < 3 && (
            <div className="lb-invite">
              <span>{club.members.length === 1 ? 'Just you so far.' : 'Room for more.'} Friends join with their own wallet from the link.</span>
              {inviteBtn('btn line sm')}
            </div>
          )}
          {club.gate && <p className="fine" style={{ marginTop: 12 }}>Holding is checked on chain (Goral.cardsOfStock). Sell or burn your last {club.gate} card and anyone can drop you; the holders-only packs close for you too.</p>}
        </aside>
      </div>
    </div>
  );
}
