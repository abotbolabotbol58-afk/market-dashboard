import 'server-only';
import { fetchWithTimeout, mapLimit } from './cache';
import { db } from './db';
import { logger } from './logger';
import { INDEX_SYMBOLS } from './symbols';
import { savePost, type RawPost } from './x';

/*
 * Free sources for tracked accounts: the same people post on Bluesky (open public API)
 * or run public Telegram channels (t.me/s/<channel> preview page). No API keys, no cost.
 */
const log = logger('mirrors');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface BskyFeed {
  feed?: {
    post: { uri: string; record?: { text?: string; createdAt?: string }; likeCount?: number; repostCount?: number };
    reason?: unknown; // present for reposts
  }[];
}

export async function fetchBluesky(handle: string): Promise<RawPost[]> {
  const res = await fetchWithTimeout(
    `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(handle)}&limit=30&filter=posts_no_replies`,
    { headers: { Accept: 'application/json' } },
  );
  if (!res.ok) throw new Error(`Bluesky ${handle}: HTTP ${res.status}`);
  const body = (await res.json()) as BskyFeed;
  return (body.feed ?? [])
    .filter((f) => !f.reason && f.post.record?.text)
    .map((f) => {
      const rkey = f.post.uri.split('/').pop() ?? f.post.uri;
      return {
        id: `bsky:${rkey}`,
        source: 'bluesky' as const,
        text: f.post.record?.text ?? '',
        createdAt: new Date(f.post.record?.createdAt ?? Date.now()),
        url: `https://bsky.app/profile/${handle}/post/${rkey}`,
        likes: f.post.likeCount ?? 0,
        reposts: f.post.repostCount ?? 0,
      };
    });
}

function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function fetchTelegram(channel: string): Promise<RawPost[]> {
  const res = await fetchWithTimeout(`https://t.me/s/${encodeURIComponent(channel)}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } });
  if (!res.ok) throw new Error(`Telegram ${channel}: HTTP ${res.status}`);
  const html = await res.text();
  const out: RawPost[] = [];
  for (const chunk of html.split('data-post="').slice(1)) {
    const postId = chunk.slice(0, chunk.indexOf('"')); // "<channel>/<n>"
    const n = postId.split('/')[1];
    const textHtml = chunk.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    const time = chunk.match(/<time datetime="([^"]+)"/)?.[1];
    if (!n || !textHtml || !time) continue;
    // Drop the channel's own "(@Channel)" signature line.
    const text = htmlToText(textHtml).replace(/\n?\(@\w+\)\s*$/, '').trim();
    if (text.length < 3) continue;
    out.push({ id: `tg:${channel.toLowerCase()}:${n}`, source: 'telegram', text, createdAt: new Date(time), url: `https://t.me/${postId}`, likes: 0, reposts: 0 });
  }
  return out;
}

export async function refreshMirrors(knownSymbols: string[]) {
  const accounts = await db.xAccount.findMany({
    where: { enabled: true, OR: [{ blueskyHandle: { not: null } }, { telegramChannel: { not: null } }] },
  });
  const known = new Set<string>([...knownSymbols, ...INDEX_SYMBOLS]);
  const weekAgo = Date.now() - 7 * 86400_000;
  const errors: string[] = [];
  let fetched = 0;
  let added = 0;
  await mapLimit(accounts, 3, async (acc) => {
    const batches: RawPost[] = [];
    if (acc.blueskyHandle) batches.push(...(await fetchBluesky(acc.blueskyHandle).catch((e) => (errors.push((e as Error).message), []))));
    if (acc.telegramChannel) batches.push(...(await fetchTelegram(acc.telegramChannel).catch((e) => (errors.push((e as Error).message), []))));
    const recent = batches.filter((p) => !isNaN(p.createdAt.getTime()) && p.createdAt.getTime() >= weekAgo);
    fetched += recent.length;
    // Skip posts already stored with one lookup (instead of a failing insert per post).
    const have = new Set((await db.xPost.findMany({ where: { id: { in: recent.map((p) => p.id) } }, select: { id: true } })).map((p) => p.id));
    for (const p of recent) {
      if (!have.has(p.id) && (await savePost({ id: acc.id, username: acc.username }, p, known))) added++;
    }
  });
  if (errors.length) log.warn('some mirror feeds failed', errors.join('; '));
  return { accounts: accounts.length, fetched, added, errors: errors.slice(0, 5) };
}
