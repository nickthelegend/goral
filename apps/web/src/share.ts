/* Sharing a pull: inside Farcaster or the Base App it composes a cast with the pull's embed (the mini app opens on it);
 * on the web it opens the system share sheet, or X's composer. The link is the server's /share/<pack> page, whose OG
 * image is the pull's meme card. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
import { sdk } from '@farcaster/miniapp-sdk';

let inMini: boolean | null = null;
export async function isMiniApp() {
  if (inMini === null) inMini = await sdk.isInMiniApp().catch(() => false);
  return inMini;
}

/** Tells the Farcaster / Base App host the app has rendered (hides its splash). Harmless on the open web. */
export async function miniAppReady() {
  if (await isMiniApp()) await sdk.actions.ready().catch(() => {});
}

export const shareQuery = (style = 'flex', caption = '') => `style=${style}${caption.trim() ? `&caption=${encodeURIComponent(caption.trim().slice(0, 48))}` : ''}`;

export async function share(packId: number, text: string, style = 'flex', caption = '') {
  const url = `${location.origin}/share/${packId}?${shareQuery(style, caption)}`;
  const msg = `${text} on Goral. Rip your own:`;
  if (await isMiniApp()) {
    await sdk.actions.composeCast({ text: msg, embeds: [url] }).catch(() => {});
    return;
  }
  if (navigator.share) {
    try { await navigator.share({ title: 'Goral pull', text: msg, url }); return; } catch { /* closed */ }
  }
  open(`https://x.com/intent/post?text=${encodeURIComponent(`${text} on Goral, built on @buildonbase. Rip your own:`)}&url=${encodeURIComponent(url)}`, '_blank', 'noopener');
}
