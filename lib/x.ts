import 'server-only';
import { fetchWithTimeout } from './cache';
import { db } from './db';
import { BREAKING_ACCOUNTS } from './defaults';
import { env } from './env';
import { analyzeSentiment, classifyImportance } from './sentiment';
import { INDEX_SYMBOLS, tickersToField } from './symbols';
import { extractTickers } from './tickers';

export const xEnabled = () => env.xBearer.length > 0;

interface XTweet {
  id: string;
  text: string;
  author_id: string;
  created_at: string;
  public_metrics?: { like_count?: number; retweet_count?: number };
}
interface XUser {
  id: string;
  username: string;
  name: string;
}

function errorFor(status: number, body: string): Error {
  if (status === 401) return new Error('X: ה-Bearer Token לא תקין');
  if (status === 402) return new Error('X: נדרש תשלום/קרדיטים בחשבון ה-Developer');
  if (status === 403) return new Error('X: לחשבון ה-API אין הרשאה לחיפוש פוסטים (נדרשת תוכנית בתשלום)');
  if (status === 429) return new Error('X: חריגה ממגבלת הבקשות, ינסה שוב מאוחר יותר');
  return new Error(`X HTTP ${status}: ${body.slice(0, 200)}`);
}

// Builds "(from:a OR from:b ...) -is:retweet" queries that fit X's 512-char limit.
function buildQueries(usernames: string[]): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  const wrap = (parts: string[]) => `(${parts.join(' OR ')}) -is:retweet`;
  for (const u of usernames) {
    const next = [...cur, `from:${u}`];
    if (wrap(next).length > 500 && cur.length) {
      out.push(wrap(cur));
      cur = [`from:${u}`];
    } else cur = next;
  }
  if (cur.length) out.push(wrap(cur));
  return out;
}

export async function refreshX(knownSymbols: string[]) {
  if (!xEnabled()) return { skipped: true, reason: 'X_BEARER_TOKEN לא מוגדר' };
  const accounts = await db.xAccount.findMany({ where: { enabled: true } });
  if (!accounts.length) return { skipped: true, reason: 'אין חשבונות פעילים' };
  const byName = new Map(accounts.map((a) => [a.username.toLowerCase(), a]));
  const known = new Set<string>([...knownSymbols, ...INDEX_SYMBOLS]);

  const latest = await db.xPost.findFirst({ where: { source: 'x' }, orderBy: { createdAt: 'desc' } });
  // since_id must be within the 7-day recent-search window.
  const sinceId = latest && Date.now() - latest.createdAt.getTime() < 6.5 * 86400_000 ? latest.id : null;

  let fetched = 0;
  let added = 0;
  for (const query of buildQueries(accounts.map((a) => a.username))) {
    const params = new URLSearchParams({
      query,
      max_results: '100',
      'tweet.fields': 'created_at,public_metrics,author_id',
      expansions: 'author_id',
      'user.fields': 'username,name',
    });
    if (sinceId) params.set('since_id', sinceId);
    const res = await fetchWithTimeout(`https://api.x.com/2/tweets/search/recent?${params}`, {
      headers: { Authorization: `Bearer ${env.xBearer}` },
    }, 15000);
    if (!res.ok) throw errorFor(res.status, await res.text().catch(() => ''));
    const body = (await res.json()) as { data?: XTweet[]; includes?: { users?: XUser[] } };
    const users = new Map((body.includes?.users ?? []).map((u) => [u.id, u]));

    for (const u of users.values()) {
      const acc = byName.get(u.username.toLowerCase());
      if (acc && (acc.xUserId !== u.id || acc.displayName !== u.name)) {
        await db.xAccount.update({ where: { id: acc.id }, data: { xUserId: u.id, displayName: u.name } });
      }
    }

    for (const t of body.data ?? []) {
      fetched++;
      const user = users.get(t.author_id);
      const acc = user ? byName.get(user.username.toLowerCase()) : undefined;
      if (!user || !acc) continue;
      const ok = await savePost(
        { id: acc.id, username: acc.username },
        {
          id: t.id,
          source: 'x',
          text: t.text,
          createdAt: new Date(t.created_at),
          url: `https://x.com/${user.username}/status/${t.id}`,
          likes: t.public_metrics?.like_count ?? 0,
          reposts: t.public_metrics?.retweet_count ?? 0,
        },
        known,
      );
      if (ok) added++;
    }
  }
  return { fetched, added };
}

export interface RawPost {
  id: string;
  source: 'x' | 'bluesky' | 'telegram';
  text: string;
  createdAt: Date;
  url: string;
  likes: number;
  reposts: number;
}

// Stores one post with sentiment / tickers / importance. Returns false for duplicates.
export async function savePost(account: { id: string; username: string }, p: RawPost, known: Set<string>): Promise<boolean> {
  const s = analyzeSentiment(p.text);
  try {
    await db.xPost.create({
      data: {
        id: p.id,
        accountId: account.id,
        username: account.username,
        source: p.source,
        text: p.text.slice(0, 4000),
        createdAt: p.createdAt,
        tickers: tickersToField(extractTickers(p.text, known)),
        sentiment: s.score,
        sentimentLabel: s.label,
        sentimentConfidence: s.confidence,
        importance: classifyImportance(p.text, { breakingSource: BREAKING_ACCOUNTS.has(account.username.toLowerCase()) }),
        url: p.url,
        likes: p.likes,
        reposts: p.reposts,
      },
    });
    return true;
  } catch {
    return false; // duplicate id: already stored
  }
}

export async function pingX(): Promise<void> {
  const res = await fetchWithTimeout('https://api.x.com/2/users/by/username/LizAnnSonders', {
    headers: { Authorization: `Bearer ${env.xBearer}` },
  });
  if (!res.ok) throw errorFor(res.status, await res.text().catch(() => ''));
}
