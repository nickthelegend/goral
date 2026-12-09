/* Goral web: the landing, on Seter's night system. An aubergine hero: the headline on the left with one italic lavender
 * word, a purple-crystal sealed pack glowing on the right with crystal objects (card, coin, VRF die, capsule) drifting in
 * pointer and scroll parallax, one white pill CTA and one live line from the chain; then the sections. Every number is
 * live. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { RARITY_COLORS, api, plural, usd, who } from './api.ts';
import { CardView, ErrorNote, Obj, PackArt, Skel, Wordmark, logoSrc, useLive } from './ui.tsx';
import { DropClock } from './collect.tsx';
import type { Ctx } from './App.tsx';

/** One floating object: drifts with the pointer (depth) and the scroll (speed). Static under reduced motion. */
function Float({ name, depth, speed, className, mx, my, scroll }: { name: string; depth: number; speed: number; className: string; mx: MotionValue<number>; my: MotionValue<number>; scroll: MotionValue<number> }) {
  const reduce = useReducedMotion();
  const x = useTransform(mx, (v) => v * depth);
  const sy = useTransform(scroll, [0, 800], [0, -speed]);
  const py = useTransform(my, (v) => v * depth);
  const y = useTransform([sy, py] as MotionValue<number>[], ([a, b]) => (a as number) + (b as number));
  return (
    <motion.div className={`fl ${className}`} style={reduce ? undefined : { x, y }} initial={reduce ? false : { opacity: 0, scale: 0.86, y: 24 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.2, 0.7, 0.2, 1] }}>
      <Obj name={name} className="fl-img" bob={!reduce} />
    </motion.div>
  );
}


export function Landing({ ctx, connectionError }: { ctx: Ctx; connectionError: boolean }) {
  const feed = useLive(() => api.feed(), [], 15000);
  const feeds = useLive(() => api.feeds(), [], 60000);
  const partners = useLive(() => api.partners(), [], 0);
  const stats = useLive(() => api.stats(), [], 15000);
  const packs = (ctx.packs ?? []).filter((p) => !p.holdersOnly && !p.drop);
  const drops = (ctx.packs ?? []).filter((p) => p.drop);
  const drop = drops.find((p) => p.drop!.issued < p.drop!.cap && p.drop!.endsAt > p.drop!.chainTime && p.drop!.startsAt <= p.drop!.chainTime) ?? drops.at(-1);
  const pulls = feed.v?.pulls ?? [];
  const last = pulls[0];
  const vaultUsd = packs.reduce((a, p) => a + p.reserve.freeUnits * (p.stock.priceUsd ?? 0), 0);
  const net = ctx.health?.network;
  const chain = net === 'fork' ? 'Base mainnet fork' : 'Base';

  const live = !connectionError && ctx.health?.ok && ctx.health.goral;
  const networkLabel = connectionError ? 'Connection unavailable' : !ctx.health ? 'Checking Base connection…'
    : !ctx.health.ok ? 'Chain unavailable' : !ctx.health.goral ? 'Setup required' : `Live on ${chain}`;

  // pointer parallax, sprung so it settles like weight
  const hero = useRef<HTMLElement>(null);
  const rx = useMotionValue(0), ry = useMotionValue(0);
  const mx = useSpring(rx, { stiffness: 60, damping: 18 }), my = useSpring(ry, { stiffness: 60, damping: 18 });
  const { scrollY } = useScroll();
  const onMove = (e: React.PointerEvent) => {
    const b = hero.current?.getBoundingClientRect();
    if (!b || e.pointerType !== 'mouse') return;
    rx.set(((e.clientX - b.left) / b.width - 0.5) * 2);
    ry.set(((e.clientY - b.top) / b.height - 0.5) * 2);
  };
  const best = [...pulls].filter((p) => p.best).sort((a, b) => b.best!.rarity - a.best!.rarity || b.packId - a.packId).slice(0, 4);

  return (
    <div className="site">
      <header className="l-nav">
        <a href="#" aria-label="Goral home"><Wordmark /></a>
        <nav aria-label="Primary">
          <a href="#how" className="l-link">How it's fair</a>
          <a href="#packs" className="pill-white">Open app</a>
        </nav>
      </header>

      <section className="l-hero" ref={hero} onPointerMove={onMove} onPointerLeave={() => { rx.set(0); ry.set(0); }}>
        <div className="l-hero-in">
          <div className="l-hero-copy">
            <span className="l-live">{live && <span className="dot" aria-hidden="true" />}{networkLabel}{live && stats.v ? ` · ${plural(stats.v.packsOpened, 'pack')} opened` : ''}</span>
            <h1>Rip a pack.<br />Pull <em>real</em> stock.</h1>
            <p className="l-lede">Every card holds real tokenized stock, from 0.5× to a 1,000× Grail. Chainlink VRF picks the rarity, and anyone can check the draw.</p>
            <div className="l-cta">
              <a href={drop?.reserve.canBuy ? `#packs/${drop.id}` : "#packs"} className="pill-primary pill-xl">{drop?.reserve.canBuy ? `Open ${drop.name}` : `Rip a ${packs[0] ? usd(packs[0].priceUsd) : '$1'} pack`}</a>
              <a href="#how" className="pill-ghost pill-xl">How it's fair</a>
            </div>
            {drop?.drop && <DropClock drop={drop.drop} name={drop.name} />}
            <p className="l-sub" aria-live="polite">
              {feed.err ? 'The chain is unreachable right now.'
                : !feed.v ? 'Reading the latest pull…'
                : last?.best ? <>Last pull: <b style={{ color: last.best.rarity >= 4 ? 'var(--gold)' : RARITY_COLORS[last.best.rarity] }}>{last.best.name} {last.best.mult}× {last.best.stock}</b> by {who(last.to, last.name)}</>
                : `No packs opened yet on ${chain}. Be the first.`}
            </p>
          </div>
          <div className="l-hero-art" aria-hidden="true">
            <div className="hero-glow" />
            <Float name="hero" className="f-hero" depth={-10} speed={40} mx={mx} my={my} scroll={scrollY} />
            <Float name="card" className="f-card" depth={-26} speed={150} mx={mx} my={my} scroll={scrollY} />
            <Float name="coin" className="f-coin" depth={22} speed={70} mx={mx} my={my} scroll={scrollY} />
            <Float name="dice" className="f-dice" depth={30} speed={110} mx={mx} my={my} scroll={scrollY} />
            <Float name="capsule" className="f-capsule" depth={-18} speed={90} mx={mx} my={my} scroll={scrollY} />
          </div>
        </div>
      </section>

      <main id="main">
        <section className="l-sec" id="how">
          <header className="l-head"><p className="lbl">How it works</p><h2>The prize is real stock. Anyone can check the draw.</h2></header>
          <ol className="beats">
            <li>
              <div className="beat-side"><span className="beat-n">01</span><Obj name="pack" size={96} className="beat-obj" /></div>
              <div className="beat-copy"><h3>Tear a pack open.</h3><p>Drag the tear strip: that is the buy, {packs[0] ? usd(packs[0].priceUsd) : '$1'} of USDC for {packs[0]?.cards ?? 5} cards. Each card is an NFT holding real Coinbase tokenized stock; rarity is how much stock goes in, from 0.5× to a 1,000× Grail.</p></div>
              <div className="beat-live">{packs[0] ? <p className="beat-fig"><b>{(packs[0].evBps / 100).toFixed(2)}%</b><span>expected value per card, computed by the contract from odds frozen at creation. On average you get back less than you pay.</span></p> : ctx.packsErr ? <p className="beat-fig"><b>—</b><span>The packs can't be read right now.</span></p> : <Skel h={90} />}</div>
            </li>
            <li>
              <div className="beat-side"><span className="beat-n">02</span><Obj name="dice" size={96} className="beat-obj" /></div>
              <div className="beat-copy"><h3>Chainlink VRF rolls the dice.</h3><p>Every pack is a request to Chainlink's VRF v2.5 coordinator on Base. It checks a proof before Goral sees the number, and its address is fixed in the contract: nobody can swap the dice.</p></div>
              <div className="beat-live"><p className="beat-fig"><b className="mono-fig">{ctx.health ? `${ctx.health.vrf.coordinator.slice(0, 6)}…${ctx.health.vrf.coordinator.slice(-4)}` : '…'}</b><span>VRFCoordinatorV2_5 on Base, immutable in Goral. Flip shows the result of checking a card’s proof against the coordinator record.</span></p></div>
            </li>
            <li>
              <div className="beat-side"><span className="beat-n">03</span><Obj name="card" size={96} className="beat-obj" /></div>
              <div className="beat-copy"><h3>Keep it, sell it, gift it.</h3><p>Hold the card at the live Chainlink price, sell it for USDC in one tap with a minimum the contract enforces, send it sealed to a Basename, or burn it and the stock is yours.</p></div>
              <div className="beat-live">{ctx.packs ? <p className="beat-fig"><b>{usd(vaultUsd)}</b><span>of stock in the vault right now, at Chainlink prices. A pack sells only while every card in it could be a Grail.</span></p> : ctx.packsErr ? <p className="beat-fig"><b>—</b><span>The vault can't be read right now.</span></p> : <Skel h={90} />}</div>
            </li>
          </ol>
        </section>

        <section className="l-sec" id="live">
          <header className="l-head l-head-row">
            <div><p className="lbl">{networkLabel}</p><h2>Latest pulls.</h2></div>
            <a href="#feed" className="l-more">Community and leaderboards →</a>
          </header>
          <dl className="l-stats">
            <div><dt>Packs opened</dt><dd>{stats.v ? stats.v.packsOpened.toLocaleString('en-US') : '—'}</dd></div>
            <div><dt>Holders</dt><dd>{stats.v ? stats.v.holders.toLocaleString('en-US') : '—'}</dd></div>
            <div><dt>Gifts sent</dt><dd>{stats.v ? stats.v.giftsSent.toLocaleString('en-US') : '—'}</dd></div>
            <div><dt>Chainlink feeds live</dt><dd>{feeds.v ? feeds.v.feeds.filter((f) => f.price).length : '—'}</dd></div>
          </dl>
          {feed.err ? <ErrorNote err={feed.err} /> : !feed.v ? <Skel h={280} /> : best.length === 0 ? <p className="l-empty">No packs opened yet on this deployment.</p> : (
            <div className="l-pulls">
              {best.map((p) => (
                <a key={p.packId} href={`#flip/${p.best!.cardId}`} className="l-pull">
                  <CardView c={{ id: p.best!.cardId, stock: p.best!.stock, rarity: p.best!.rarity, rarityName: p.best!.name, mult: p.best!.mult }} size="sm" />
                  <div><b style={{ color: RARITY_COLORS[p.best!.rarity] }}>{p.best!.name} {p.best!.mult}×</b><span>{who(p.to, p.name)} · pack #{p.packId}</span><span>{usd(p.valueAtPullUsd)} of stock from {usd(p.priceUsd)}</span></div>
                </a>
              ))}
            </div>
          )}
          <div className="l-packs">
            {ctx.packsErr ? <ErrorNote err={ctx.packsErr} /> : !ctx.packs ? <Skel h={300} /> : packs.map((p) => (
              <a key={p.id} href={`#packs/${p.id}`} className="l-pack">
                <PackArt stock={p.stock.key} />
                <div className="l-pack-meta"><b>{p.name}</b><span>{p.stock.symbol} {usd(p.stock.priceUsd)} · Chainlink</span><span className="l-pack-top">Top pull {p.rarities[7]!.mult.toLocaleString('en-US')}× · 1 in {p.rarities[7]!.oneIn.toLocaleString('en-US')}</span></div>
              </a>
            ))}
          </div>
        </section>

        <section className="l-sec" id="tech">
          <header className="l-head"><p className="lbl">What runs where</p><h2>Nothing here asks for trust.</h2></header>
          <div className="tech">
            <article><Obj name="dice" size={64} className="tech-obj" /><h3>Chainlink VRF v2.5</h3><p>Goral asks <code>VRFCoordinatorV2_5</code> for a word per pack and pays from its subscription, so you need only USDC. The coordinator verifies the VRF proof, then calls <code>rawFulfillRandomWords</code>.</p></article>
            <article><Obj name="coin" size={64} className="tech-obj" /><h3>Chainlink equity feeds</h3><p>Pack sizes and card values read Chainlink's Coinbase tokenized-equity feeds; NVIDIA and Tesla price 24/7. A feed older than four days pauses sales instead of guessing.</p></article>
            <article><Obj name="vault" size={64} className="tech-obj" /><h3>Five Grails, always covered</h3><p>A pack sells only while the vault can pay a Grail on every card in it. The owner can withdraw only stock no card is owed.</p></article>
            <article><Obj name="card" size={64} className="tech-obj" /><h3>Sell in one tap</h3><p><code>sellCard</code> burns the card and swaps its stock to USDC through KyberSwap in one transaction, paying at least the minimum you were quoted.</p></article>
            <article><Obj name="gift" size={64} className="tech-obj" /><h3>Sealed gifts, Secret Santa</h3><p>A sealed pack for a Basename, locked until a date; only they can rip it. Never ripped? Sixty days later the giver reclaims every cent. VRF deals Secret Santa circles as one cycle.</p></article>
            <article><Obj name="megaphone" size={64} className="tech-obj" /><h3>Every pull is a post</h3><p>On-chain reactions, a 1200×630 meme card for X, Farcaster and the Base App, leaderboards, and holder clubs whose gate is checked on chain.</p></article>
          </div>
        </section>

        <section className="l-sec" id="feeds">
          <header className="l-head"><p className="lbl">Priced by Chainlink</p><h2>Every equity feed on Base, read live.</h2></header>
          {feeds.err ? <ErrorNote err={feeds.err} /> : !feeds.v ? <Skel h={300} /> : (
            <div className="l-table-wrap">
              <table className="l-table">
                <thead><tr><th>Stock</th><th>Feed</th><th>Hours</th><th className="r">Price</th><th className="r">Updated</th></tr></thead>
                <tbody>{feeds.v.feeds.map((f) => (
                  <tr key={f.feed}>
                    <td><span className="stock-cell">{f.inGoral && <img className="logo-dot" src={logoSrc(f.key)} alt="" />}{f.key}{f.inGoral && <span className="pill accent">in Goral</span>}</span></td>
                    <td className="mono">{f.feed.slice(0, 10)}…</td>
                    <td>{f.hours}</td>
                    <td className="r"><b>{f.price == null ? 'unreadable' : usd(f.price)}</b></td>
                    <td className="r dim">{f.updatedAt ? new Date(f.updatedAt * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>

        <section className="l-sec" id="status">
          <header className="l-head"><p className="lbl">Honest status</p><h2>What is live, and what is not.</h2></header>
          <div className="l-status">
            <div><h3>{networkLabel}</h3><ul><li>Packs, Chainlink VRF draws, Chainlink prices</li><li>Sell, burn, sets</li><li>Gifts, time locks, Secret Santa</li><li>Clubs, reactions, leaderboards, share cards</li><li>Agent, MCP, x402</li></ul></div>
            <div><h3>Not yet</h3><ul>{net === 'fork' && <li>Mainnet deployment (the runbook is ready)</li>}<li>A Builder Code and CDP gas sponsorship: Setup required</li><li>Farcaster account association: Setup required</li><li>Partner launchpad prizes (need a real token launch)</li></ul></div>
            <div><h3>Partners</h3>{partners.err ? <ErrorNote err={partners.err} /> : !partners.v ? <Skel h={120} /> : <ul>{partners.v.map((p) => <li key={p.partner}><a href={p.docs} target="_blank" rel="noreferrer">{p.partner}</a>: {p.status === 'live' ? 'live' : /Setup/.test(p.status) ? 'Setup required' : 'not integrated'}</li>)}</ul>}</div>
          </div>
        </section>

        <section className="l-sec" id="faq">
          <header className="l-head"><p className="lbl">Questions</p><h2>Before you rip.</h2></header>
          <div className="faq">
            <details><summary>Is this gambling?</summary><p>Packs are random and on average a card holds less than its share of the price; the expected value is published per series. Goral is 18+, blocked for US persons and where paid random packs are restricted, and asks you to confirm before your first pack.</p></details>
            <details><summary>Do I own the stock?</summary><p>Each card is an ERC-721 backed 1:1 by the Coinbase tokenized stock it records. Burn it and the tokens go to your wallet; they carry economic exposure, not shareholder rights.</p></details>
            <details><summary>Who picks the cards?</summary><p>Chainlink VRF v2.5. The coordinator on Base verifies a proof before calling Goral back, and Flip lets anyone redo the draw from public data.</p></details>
            <details><summary>What does selling cost?</summary><p>Selling burns the card and swaps its stock to USDC on KyberSwap's best route in the same transaction. You see the quote and the minimum first; if less comes back, it reverts.</p></details>
            <details><summary>Who can buy packs?</summary><p>Adults outside the United States and its territories, and outside countries where paid random draws or these stock tokens are restricted. The app checks your country before every purchase, sale and gift claim, and asks you to confirm you are eligible before your first pack. Anyone can browse and verify cards.</p></details>
            <details><summary>What happens to a gift nobody opens?</summary><p>Sixty days after it unlocks, the giver can reclaim every cent, and the stock it locked goes back to the vault.</p></details>
          </div>
        </section>
      </main>

      <footer className="l-foot">
        <div className="l-foot-row">
          <Wordmark />
          <p>Stock packs on Base, drawn by Chainlink VRF. 18+, not for US persons. Not affiliated with Coinbase, Base, Chainlink or any listed company. MIT · © 2026 Nivesh Gajengi</p>
          <div className="l-foot-links"><a href="https://github.com/nickthelegend/goral" target="_blank" rel="noreferrer">GitHub</a><a href={ctx.health?.vrf.docs ?? 'https://docs.chain.link/vrf'} target="_blank" rel="noreferrer">Chainlink VRF</a><a href="#flip">Flip a card</a></div>
        </div>
        <p className="l-foot-mark" aria-hidden="true">גורל</p>
      </footer>
    </div>
  );
}
