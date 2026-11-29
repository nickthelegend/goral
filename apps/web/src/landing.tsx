/* Goral web: the landing, in Kuroko's structure (specs/gorak-web-look.md): a stage hero with a spotlit pack and a live
 * card, a live strip, how it works, the packs, a "built so you can check it" bento, every Chainlink equity feed on Base,
 * partners, what is live and what is not, questions, and a cobalt CTA footer. Every number is live.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { RARITY_COLORS, api, usd, who } from './api.ts';
import { CardView, ErrorNote, Logo, PackArt, Skel, logoSrc, useLive } from './ui.tsx';
import type { Ctx } from './App.tsx';

export function Landing({ ctx }: { ctx: Ctx }) {
  const feed = useLive(() => api.feed(), [], 15000);
  const feeds = useLive(() => api.feeds(), [], 60000);
  const partners = useLive(() => api.partners(), [], 0);
  const stats = useLive(() => api.stats(), [], 15000);
  const packs = (ctx.packs ?? []).filter((p) => !p.holdersOnly);
  const last = feed.v?.pulls[0];
  const vaultUsd = (ctx.packs ?? []).filter((p) => !p.holdersOnly).reduce((a, p) => a + p.reserve.freeUnits * (p.stock.priceUsd ?? 0), 0);
  const net = ctx.health?.network;
  return (
    <>
      <section className="stage hero stage-bg">
        <div className="floor" />
        <div className="wrap">
          <div>
            <span className="eyebrow">Stock packs on Base</span>
            <h1 style={{ marginTop: 16 }}>Rip a pack.<br />Pull real <em>stock.</em></h1>
            <p className="lede">Every card holds Coinbase tokenized stock, valued by Chainlink. Chainlink VRF draws the cards against odds frozen on chain. Hold it, sell it for USDC in one tap, gift it sealed, or burn it for the shares' tokens.</p>
            <div className="row">
              <a className="btn accent lg" href="#packs">Rip your first pack</a>
              <a className="btn ghost lg" href="#fair">How it's fair</a>
            </div>
            <div className="live-line"><span className="pulse"><i /></span>{ctx.health ? `${net === 'fork' ? 'Base mainnet fork' : 'Base mainnet'} · block ${Number(ctx.health.block).toLocaleString('en-US')}` : 'Connecting…'} · VRF {ctx.health?.vrf.coordinator.slice(0, 8)}…</div>
          </div>
          <div className="hero-art">
            <PackArt stock="NVDA" />
            <div className="float-card">
              <span className="eyebrow">Latest pull · live</span>
              {feed.err ? <ErrorNote err={feed.err} /> : !feed.v ? <Skel h={90} /> : !last ? <p className="muted" style={{ marginTop: 8 }}>No packs opened yet on this deployment. Be the first.</p> : (
                <div className="row" style={{ marginTop: 10, flexWrap: 'nowrap', alignItems: 'center' }}>
                  <div style={{ width: 64, flex: 'none' }}>{last.best && <CardView c={{ stock: last.best.stock, rarity: last.best.rarity, rarityName: last.best.name, mult: last.best.mult }} size="sm" />}</div>
                  <div><b style={{ color: last.best ? RARITY_COLORS[last.best.rarity] : undefined }}>{last.best?.name} {last.best?.mult}× {last.best?.stock}</b><div className="muted" style={{ fontSize: 13 }}>{who(last.to, last.name)} · {usd(last.valueAtPullUsd)} from {usd(last.priceUsd)}</div></div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="strip">
        <div className="wrap">
          <div className="stat"><div className="k">Packs opened</div><div className="v">{stats.v ? stats.v.packsOpened.toLocaleString('en-US') : '—'}<small>{stats.v ? `${stats.v.holders} holders` : ''}</small></div></div>
          <div className="stat"><div className="k">Stock in the vault</div><div className="v">{ctx.packs ? usd(vaultUsd) : '—'}<small>at Chainlink</small></div></div>
          <div className="stat"><div className="k">Chainlink equity feeds</div><div className="v">{feeds.v ? feeds.v.feeds.filter((f) => f.price).length : '—'}<small>on Base</small></div></div>
          <div className="stat"><div className="k">Expected value</div><div className="v">{packs[0] ? `${(packs[0].evBps / 100).toFixed(2)}%` : '—'}<small>per card</small></div></div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">How it works</span>
          <h2 style={{ marginTop: 10 }}>The prize is real stock, and anyone can check the draw.</h2>
          <div className="steps">
            <div className="step"><div className="n">01</div><h3>Rip a pack</h3><p>Pay $1 of USDC. Chainlink VRF draws each card on Base; rarity is how much stock goes in it, from 0.5× to a 1,000× Grail.</p></div>
            <div className="step"><div className="n">02</div><h3>Keep, sell, gift</h3><p>Every card is an NFT holding real NVDAc, TSLAc, SPCXc or AAPLc. Sell it for USDC in one tap, send it time-locked, or burn it for the stock.</p></div>
            <div className="step"><div className="n">03</div><h3>Flip any card</h3><p>Redo the draw yourself: the VRF proof, the random word and the roll, from public data, against odds frozen when the series was made.</p></div>
          </div>
        </div>
      </section>

      <section className="section tight" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="between"><h2>Four foil packs.</h2><a className="link" href="#packs">Open the shelf →</a></div>
          <div className="grid3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', marginTop: 24 }}>
            {!ctx.packs ? <Skel h={300} /> : packs.map((p) => (
              <a key={p.id} href="#packs" className="tile dark" style={{ minHeight: 0, alignItems: 'center', textAlign: 'center' }}>
                <PackArt stock={p.stock.key} style={{ width: 160 }} />
                <h3>{p.name}</h3>
                <p>{p.stock.symbol} {usd(p.stock.priceUsd)} · {usd(p.priceUsd)} a pack</p>
                <span className="pill dark">Top: {p.rarities[7]!.mult.toLocaleString('en-US')}× · 1 in {p.rarities[7]!.oneIn.toLocaleString('en-US')}</span>
              </a>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="fair" style={{ background: 'var(--surface-2)', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}>
        <div className="wrap">
          <span className="eyebrow">Built so you can check it</span>
          <h2 style={{ marginTop: 10 }}>Nothing here asks for trust.</h2>
          <div className="bento">
            <div className="tile dark wide"><span className="eyebrow">Randomness</span><h3>Chainlink VRF v2.5</h3><p>Every pack is a request to Chainlink's coordinator on Base. The coordinator checks a VRF proof before Goral sees a number, and the coordinator address is fixed in the contract: nobody can swap the dice.</p><span className="mono" style={{ fontSize: 12, color: 'var(--on-stage-3)' }}>{ctx.health?.vrf.coordinator}</span></div>
            <div className="tile wide"><span className="eyebrow">Prices</span><h3>Chainlink equity feeds</h3><p>Pack sizes and card values use Chainlink's Coinbase tokenized-equity feeds on Base; NVIDIA and Tesla price 24/7. A stale feed pauses sales instead of guessing.</p></div>
            <div className="tile"><span className="eyebrow">Solvency</span><h3>Five Grails, always covered</h3><p>A pack sells only while the vault can pay a Grail on every card in it. The owner can never touch stock that backs a card.</p></div>
            <div className="tile tint"><span className="eyebrow">Exit</span><h3>Sell in one tap</h3><p>Burn and swap through KyberSwap in one transaction, with a quoted minimum the contract enforces.</p></div>
            <div className="tile"><span className="eyebrow">Odds</span><h3>Frozen, with EV published</h3><p>{packs[0] ? `${(packs[0].evBps / 100).toFixed(2)}%` : '92.13%'} per card, computed by the contract. On average you get back less than you pay; we say so.</p></div>
            <div className="tile wide"><span className="eyebrow">Gifts</span><h3>Sealed, time-locked, Secret Santa</h3><p>Send a sealed pack to a Basename, locked until a date. Run a Secret Santa where VRF deals one cycle so nobody gets their own. An unclaimed gift refunds its giver.</p></div>
            <div className="tile dark wide"><span className="eyebrow">Community</span><h3>Clubs with real perks</h3><p>Shared binders, on-chain reactions, leaderboards, meme cards for every pull. Holders' clubs and holders-only packs check your holding on chain; sell out and the perk is gone.</p></div>
            <div className="tile full"><span className="eyebrow">Agents</span><h3>A Claude Haiku guide, an MCP server, and x402 rips</h3><p>Ask the agent about odds before you rip; it shows every tool call and only ever prepares a transaction for your wallet. Other agents can buy a pack over x402 with USDC alone.</p></div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <span className="eyebrow">Stocks priced by Chainlink</span>
          <h2 style={{ marginTop: 10 }}>Every equity feed on Base, live.</h2>
          <p className="sub">Read from each feed's latestRoundData right now. Goral's packs use four of them; the rest are what a new series can price from.</p>
          {feeds.err ? <ErrorNote err={feeds.err} /> : !feeds.v ? <Skel h={300} /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Stock</th><th>Feed</th><th>Hours</th><th className="r">Price</th><th className="r">Updated</th></tr></thead>
                <tbody>{feeds.v.feeds.map((f) => (
                  <tr key={f.feed}>
                    <td><span className="stock-cell">{f.inGoral && <img className="logo-dot" src={logoSrc(f.key)} alt="" />}{f.key}{f.inGoral && <span className="pill accent">in Goral</span>}</span></td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{f.name} · {f.feed.slice(0, 10)}…</td>
                    <td>{f.hours}</td>
                    <td className="r"><b>{f.price == null ? 'unreadable' : usd(f.price)}</b></td>
                    <td className="r muted">{f.updatedAt ? new Date(f.updatedAt * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="section tight" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <span className="eyebrow">Partners</span>
          <h2 style={{ marginTop: 10 }}>Base Stocks Maxxing partners, wired in where they have an API.</h2>
          {partners.err ? <ErrorNote err={partners.err} /> : !partners.v ? <Skel h={160} /> : (
            <div className="grid3" style={{ marginTop: 24 }}>
              {partners.v.map((p) => (
                <div key={p.partner} className="panel">
                  <div className="between"><b>{p.partner}</b><span className={`pill ${p.status === 'live' ? 'ok' : /Setup/.test(p.status) ? 'warn' : ''}`}>{p.status === 'live' ? 'Live' : /Setup/.test(p.status) ? 'Setup required' : 'Not integrated'}</span></div>
                  <p className="muted" style={{ marginTop: 8, fontSize: 14 }}>{p.what}</p>
                  <a className="link" style={{ fontSize: 13.5, marginTop: 8, display: 'inline-block' }} href={p.docs} target="_blank" rel="noreferrer">Docs</a>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="section" style={{ paddingTop: 24 }}>
        <div className="wrap">
          <span className="eyebrow">Honest status</span>
          <h2 style={{ marginTop: 10 }}>What is live, and what is not.</h2>
          <div className="live3">
            <div className="col"><h4>Live {net === 'fork' ? 'on a Base mainnet fork' : 'on Base'}</h4><ul><li>Packs, Chainlink VRF draws, Chainlink prices</li><li>Sell, burn, trade, sets</li><li>Gifts, time locks, Secret Santa</li><li>Clubs, reactions, leaderboards, share cards</li><li>Agent, MCP, x402</li></ul></div>
            <div className="col"><h4>Not yet</h4><ul>{net === 'fork' && <li>Mainnet deployment (the runbook is ready)</li>}<li>A Builder Code and CDP gas sponsorship (Setup required)</li><li>Farcaster account association for the mini app</li><li>Partner launchpad prizes (need a real token launch)</li></ul></div>
            <div className="col"><h4>Facts</h4><ul><li>Goral {ctx.health?.goral?.slice(0, 10)}…</li><li>VRF coordinator {ctx.health?.vrf.coordinator.slice(0, 10)}…</li><li>MIT licensed, open source</li><li>18+, not for US persons</li></ul></div>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <h2>Questions</h2>
          <div className="faq">
            <details><summary>Is this gambling?</summary><p>Packs are random and on average a card holds less than its share of the price (the expected value is published per series). Goral is 18+, blocked for US persons and in places where paid random packs are restricted, and asks you to confirm before your first pack.</p></details>
            <details><summary>Do I own the stock?</summary><p>Each card is an ERC-721 backed 1:1 by the Coinbase tokenized stock (B20) it records. Burn it and the tokens are sent to your wallet; they carry economic exposure, not shareholder rights.</p></details>
            <details><summary>Who picks the cards?</summary><p>Chainlink VRF v2.5. Goral requests a random word from Chainlink's coordinator on Base; the coordinator verifies a proof before calling Goral back, and Flip lets anyone redo the draw.</p></details>
            <details><summary>What does selling cost?</summary><p>Selling burns the card and swaps its stock to USDC on KyberSwap's best route in the same transaction. You see the quote and the minimum first; if less comes back, it reverts.</p></details>
            <details><summary>What happens to a gift nobody opens?</summary><p>Sixty days after it unlocks, the giver can reclaim every cent. The stock it locked goes back to the vault.</p></details>
          </div>
        </div>
      </section>

      <footer className="cta">
        <div className="wrap">
          <h2>Your first pack is a dollar.</h2>
          <div className="row"><a className="btn bone lg" href="#packs">Rip a pack</a><a className="btn ghost lg" style={{ borderColor: 'rgba(255,255,255,.5)' }} href="#gifts">Send one sealed</a></div>
          <div className="foot">
            <div><span className="brand" style={{ color: '#fff' }}><Logo /> goral</span><p style={{ marginTop: 10, opacity: .85, maxWidth: 320 }}>Stock packs on Base. 18+, not for US persons. Not affiliated with Coinbase, Base, Chainlink or any listed company.</p></div>
            <div><b>App</b><a href="#packs">Packs</a><a href="#binder">Binder</a><a href="#gifts">Gifts</a><a href="#clubs">Clubs</a></div>
            <div><b>Proof</b><a href="#flip">Flip a card</a><a href="#feed">Leaderboards</a><a href="#agent">Agent</a></div>
            <div><b>Source</b><a href="https://github.com/nickthelegend/goral" target="_blank" rel="noreferrer">GitHub</a><a href={ctx.health?.vrf.docs ?? '#'} target="_blank" rel="noreferrer">Chainlink VRF</a><span style={{ display: 'block', margin: '6px 0', opacity: .85 }}>MIT · © 2026 Nivesh Gajengi</span></div>
          </div>
        </div>
      </footer>
    </>
  );
}
