/* Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useState } from 'react';
import type { Ctx } from './App.tsx';
import { api, short } from './api.ts';
import { claimBadge } from './tx.ts';
import { Empty, ErrorNote, Obj, Skel, useLive } from './ui.tsx';

const badges = [
  ['First card', 'Hold a stock card.', 'card'],
  ['Full hand', 'Hold five cards at once.', 'pack2'],
  ['Rare company', 'Hold a Rare card or higher.', 'dice'],
] as const;

export function Profile({ ctx, address }: { ctx: Ctx; address?: string }) {
  const owner = address || ctx.wallet?.address;
  const profile = useLive(() => owner ? api.binder(owner) : Promise.resolve(null), [owner]);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const b = profile.v;
  const rare = b?.cards.find((c) => c.rarity >= 2);
  const eligible = [!!b?.cards.length, (b?.cards.length ?? 0) >= 5, !!rare];
  async function claim(tier: number) {
    if (!ctx.wallet || !ctx.health) return;
    setBusy(true); setError(null);
    try { await ctx.wallet.send([await claimBadge(ctx.health, tier, rare?.id ?? 0)]); profile.reload(); }
    catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <div className="wrap collection"><header className="page-head"><span className="eyebrow">{b?.name ?? short(owner)}</span><h1>Achievement showcase</h1>
    <p>Earn a badge with the cards you hold. It stays with your wallet when your cards change hands.</p></header>
    <ErrorNote err={profile.err || error} />
    {!owner ? <Empty title="Open your showcase" action={<button className="btn accent" onClick={ctx.connect}>Connect a wallet</button>} /> :
      !b ? !profile.err && <Skel h={220} /> : !b.badges ? <p className="note">Setup required · Deploy the achievement contract.</p> :
      <div className="grid3">{badges.map(([name, desc, art], i) => <article className="panel collection-form" key={name}>
        <Obj name={art} size={72} /><h3>{name}</h3><p className="muted">{desc}</p>
        {b.badges![i] ? <span className="pill accent">Earned · soulbound</span> :
          owner.toLowerCase() === ctx.wallet?.address.toLowerCase() && eligible[i] ? <button disabled={busy} className="btn accent" onClick={() => void claim(i)}>Claim badge</button> : <span className="fine">Unearned</span>}
      </article>)}</div>}
  </div>;
}
