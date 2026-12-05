import 'server-only';
import { db } from './db';
import { getQuotes } from './market';
import { sendPushToUser } from './push';
import type { Quote } from './types';

/*
 * Scheduled stock summary sent as a push notification at the user's chosen
 * Israel-time slots (default 16:15, 20:30, 22:50) on US trading weekdays.
 * Triggered by the 5-minute background job; each slot is sent at most once per day.
 */
const TZ = 'Asia/Jerusalem';
const WINDOW_MIN = 15; // a slot is "due" for 15 minutes after its time (cron jitter tolerance)
const MAX_STOCKS = 8;

const hm = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const weekday = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' });

export const DIGEST_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseDigestTimes(raw: string): string[] {
  return [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => DIGEST_TIME_RE.test(s)))].sort();
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function pct(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
}

function price(n: number) {
  return n >= 1000 ? n.toFixed(0) : n >= 100 ? n.toFixed(1) : n.toFixed(2);
}

function stockLine(sym: string, q: Quote | undefined, probUp?: number) {
  if (!q) return `${sym} —`;
  const ext = q.extSession && q.extChangePct != null ? ` · ${q.extSession === 'pre' ? 'Pre' : 'AH'} ${pct(q.extChangePct)}` : '';
  const ai = probUp != null ? ` · AI ${probUp >= 0.5 ? '↑' : '↓'}${Math.round(Math.max(probUp, 1 - probUp) * 100)}%` : '';
  const arrow = q.changePct > 0 ? '🟢' : q.changePct < 0 ? '🔴' : '⚪';
  return `${arrow} ${sym} ${price(q.price)} (${pct(q.changePct)})${ext}${ai}`;
}

/** The user's default watchlist (first MAX_STOCKS symbols) with quotes for it plus SPY/QQQ/IWM/VIX, and latest AI probUp. */
export async function loadSummaryData(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { defaultWatchlistId: true } });
  const lists = await db.watchlist.findMany({
    where: { userId },
    orderBy: { position: 'asc' },
    include: { items: { orderBy: { position: 'asc' }, take: MAX_STOCKS } },
  });
  const list = lists.find((w) => w.id === user?.defaultWatchlistId) ?? lists[0];
  const stocks = list?.items.map((i) => i.symbol) ?? [];
  const { quotes } = await getQuotes(['SPY', 'QQQ', 'IWM', 'VIX', ...stocks]);

  const preds = await db.prediction.findMany({ where: { symbol: { in: stocks } }, orderBy: { createdAt: 'desc' }, take: stocks.length * 3, select: { symbol: true, probUp: true } });
  const prob: Record<string, number> = {};
  for (const p of preds) if (prob[p.symbol] == null) prob[p.symbol] = p.probUp;
  return { listName: list?.name ?? 'המניות שלי', stocks, quotes, prob };
}

export async function buildDigest(userId: string, label: string) {
  const { listName, stocks, quotes, prob } = await loadSummaryData(userId);
  const list = { name: listName };

  const market = `SPY ${pct(quotes.SPY?.changePct)} · QQQ ${pct(quotes.QQQ?.changePct)} · VIX ${quotes.VIX ? price(quotes.VIX.price) : '—'}`;
  const lines = stocks.map((s) => stockLine(s, quotes[s], prob[s]));
  return {
    title: `📊 ${label} · ${list.name}`,
    body: [market, ...lines].join('\n') || 'אין מניות ברשימת המעקב',
  };
}

export async function runDigests(now = Date.now()) {
  const wd = weekday.format(now);
  if (wd === 'Sat' || wd === 'Sun') return { skipped: 'weekend' };
  const nowMin = toMin(hm.format(now));
  const dateKey = day.format(now);

  const users = await db.user.findMany({
    where: { digestEnabled: true, notifyPush: true, pushSubscriptions: { some: {} } },
    select: { id: true, digestTimes: true },
  });
  let sent = 0;
  for (const u of users) {
    for (const slot of parseDigestTimes(u.digestTimes)) {
      const diff = nowMin - toMin(slot);
      if (diff < 0 || diff >= WINDOW_MIN) continue;
      const key = `digest:${u.id}:${dateKey}:${slot}`;
      // Claim the slot first so overlapping runs never double-send.
      const claimed = await db.jobState.create({ data: { key, lastRunAt: new Date(now), lastStatus: 'running' } }).then(() => true, () => false);
      if (!claimed) continue;
      try {
        const d = await buildDigest(u.id, `עדכון ${slot}`);
        const n = await sendPushToUser(u.id, { ...d, url: '/watchlists', tag: `digest-${slot}` });
        await db.jobState.update({ where: { key }, data: { lastStatus: 'ok', info: `sent to ${n} devices` } });
        sent += n;
      } catch (e) {
        await db.jobState.update({ where: { key }, data: { lastStatus: 'error', lastError: (e as Error).message.slice(0, 300) } }).catch(() => undefined);
      }
    }
  }
  // Housekeeping: per-slot markers older than 3 days.
  await db.jobState.deleteMany({ where: { key: { startsWith: 'digest:' }, lastRunAt: { lt: new Date(now - 3 * 86400_000) } } });
  return { users: users.length, sent };
}
