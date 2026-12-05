import { fetchWithTimeout } from '@/lib/cache';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { json, route } from '@/lib/http';
import { finnhubEnabled, pingFinnhub } from '@/lib/providers/finnhub';
import { getQuote } from '@/lib/providers/yahoo';
import { pushEnabled } from '@/lib/push';
import { requireOwner } from '@/lib/users';
import { pingX, xEnabled } from '@/lib/x';

export const dynamic = 'force-dynamic';

type Check = { name: string; status: 'ok' | 'error' | 'disabled'; latencyMs: number | null; message: string };

async function probe(name: string, enabled: boolean, disabledMsg: string, fn: () => Promise<string | void>): Promise<Check> {
  if (!enabled) return { name, status: 'disabled', latencyMs: null, message: disabledMsg };
  const t = Date.now();
  try {
    const msg = await fn();
    return { name, status: 'ok', latencyMs: Date.now() - t, message: msg || 'תקין' };
  } catch (e) {
    return { name, status: 'error', latencyMs: Date.now() - t, message: e instanceof Error ? e.message : String(e) };
  }
}

export const GET = route(async (req) => {
  await requireOwner(); // system internals: site owner only
  const deep = new URL(req.url).searchParams.get('deep') === '1';
  const checks = await Promise.all([
    probe('מסד נתונים', true, '', async () => {
      await db.$queryRaw`SELECT 1`;
      const users = await db.user.count();
      return `תקין (${users} משתמשים)`;
    }),
    probe('Yahoo Finance (מחירים וגרפים)', true, '', async () => {
      const q = await getQuote('SPY');
      return `SPY ${q.price.toFixed(2)} · גיל נתון ${q.dataAgeSec} שנ׳`;
    }),
    probe('Finnhub (חדשות ושווי שוק)', finnhubEnabled(), 'FINNHUB_API_KEY לא מוגדר - חדשות יגיעו מ-RSS בלבד', () => pingFinnhub()),
    probe('X API', xEnabled(), 'X_BEARER_TOKEN לא מוגדר', async () => {
      if (deep) {
        await pingX();
        return 'החיבור תקין';
      }
      const job = await db.jobState.findUnique({ where: { key: 'x' } });
      if (job?.lastStatus === 'error') throw new Error(job.lastError ?? 'שגיאה במשיכה האחרונה');
      return job ? `משיכה אחרונה: ${job.lastRunAt.toISOString()}` : 'מוגדר, טרם בוצעה משיכה';
    }),
    probe('Bluesky / Telegram (פוסטים בחינם)', true, '', async () => {
      const job = await db.jobState.findUnique({ where: { key: 'mirrors' } });
      if (job?.lastStatus === 'error') throw new Error(job.lastError ?? 'שגיאה במשיכה האחרונה');
      const n = await db.xPost.count({ where: { source: { in: ['bluesky', 'telegram'] } } });
      return job ? `${n} פוסטים · משיכה אחרונה ${job.lastRunAt.toISOString().slice(11, 16)} UTC` : 'טרם בוצעה משיכה';
    }),
    probe('YouTube', true, '', async () => {
      const r = await fetchWithTimeout('https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=FCgb-IOz-y4&format=json');
      if (!r.ok && r.status !== 401 && r.status !== 404) throw new Error(`HTTP ${r.status}`);
      return env.youtubeKey ? 'תקין (עם YouTube API)' : 'תקין (ללא API key - סטטוס Live משוער)';
    }),
    probe('Push Notifications', pushEnabled(), 'VAPID keys לא מוגדרים', async () => 'מוגדר'),
    probe('APP_SECRET', true, '', async () => {
      if (env.appSecret.length < 32) throw new Error('APP_SECRET קצר מ-32 תווים - משימות cron לא יעבדו');
      return 'מוגדר';
    }),
  ]);
  const jobs = await db.jobState.findMany({ where: { NOT: { key: { startsWith: 'digest:' } } }, orderBy: { key: 'asc' } });
  return json({ checks, jobs, serverTime: Date.now() });
});
