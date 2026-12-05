import 'server-only';
import type { Alert, AlertEvent, User } from '@prisma/client';
import { db } from './db';
import { analyzeSymbol, getQuotes, sentimentFor } from './market';
import { computePrediction } from './predict';
import { sendPushToUser } from './push';
import { tickersToField } from './symbols';
import { ALERT_LABELS, type AlertType, type Quote } from './types';

const QUOTE_TYPES: AlertType[] = ['price_above', 'price_below', 'change_up', 'change_down', 'rvol_above'];

type Check = { hit: boolean; value: number; message: string } | null;

function fmt(n: number, d = 2) {
  return n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
}

function checkQuote(a: Alert, q: Quote): Check {
  const price = q.extPrice ?? q.price;
  const t = a.threshold;
  switch (a.type as AlertType) {
    case 'price_above':
      return { hit: price >= t, value: price, message: `${a.symbol} עלתה מעל ${fmt(t)}: ${fmt(price)}` };
    case 'price_below':
      return { hit: price <= t, value: price, message: `${a.symbol} ירדה מתחת ${fmt(t)}: ${fmt(price)}` };
    case 'change_up':
      return { hit: q.changePct >= Math.abs(t), value: q.changePct, message: `${a.symbol} עולה ${fmt(q.changePct)}% היום` };
    case 'change_down':
      return { hit: q.changePct <= -Math.abs(t), value: q.changePct, message: `${a.symbol} יורדת ${fmt(q.changePct)}% היום` };
    case 'rvol_above':
      return q.relativeVolume == null ? null : { hit: q.relativeVolume >= t, value: q.relativeVolume, message: `${a.symbol}: Volume חריג פי ${fmt(q.relativeVolume)} מהממוצע` };
    default:
      return null;
  }
}

async function checkDeep(a: Alert): Promise<Check> {
  const t = a.threshold;
  switch (a.type as AlertType) {
    case 'rsi_above':
    case 'rsi_below': {
      const { technicals } = await analyzeSymbol(a.symbol);
      if (technicals.rsi14 == null) return null;
      const r = technicals.rsi14;
      const hit = a.type === 'rsi_above' ? r >= t : r <= t;
      return { hit, value: r, message: `${a.symbol}: RSI ${a.type === 'rsi_above' ? 'מעל' : 'מתחת'} ${t} (${fmt(r, 1)})` };
    }
    case 'sentiment_above':
    case 'sentiment_below': {
      const s = await sentimentFor(a.symbol, 24);
      if (!s.count) return null;
      const hit = a.type === 'sentiment_above' ? s.score >= t : s.score <= t;
      return { hit, value: s.score, message: `${a.symbol}: Sentiment ${fmt(s.score)} (${s.count} פריטים ב-24 שעות)` };
    }
    case 'news_high': {
      const since = new Date(Math.max(a.createdAt.getTime(), a.lastTriggeredAt?.getTime() ?? 0, Date.now() - 6 * 3600_000));
      const n = await db.newsArticle.findFirst({
        where: { tickers: { contains: tickersToField([a.symbol]) }, importance: 'high', fetchedAt: { gt: since } },
        orderBy: { publishedAt: 'desc' },
      });
      return n ? { hit: true, value: 1, message: `${a.symbol}: חדשה חשובה - ${n.headline.slice(0, 140)}` } : { hit: false, value: 0, message: '' };
    }
    case 'prob_up_above':
    case 'prob_down_above': {
      const p = await computePrediction(a.symbol);
      const v = (a.type === 'prob_up_above' ? p.probUp : p.probDown) * 100;
      return { hit: v >= t, value: v, message: `${a.symbol}: הסתברות ${a.type === 'prob_up_above' ? 'עלייה' : 'ירידה'} ${fmt(v, 0)}%` };
    }
    default:
      return null;
  }
}

async function fire(a: Alert, user: Pick<User, 'id' | 'notifyPush'>, c: NonNullable<Check>): Promise<AlertEvent> {
  const [event] = await db.$transaction([
    db.alertEvent.create({ data: { alertId: a.id, userId: user.id, symbol: a.symbol, message: c.message, value: c.value } }),
    db.alert.update({ where: { id: a.id }, data: { lastTriggeredAt: new Date() } }),
  ]);
  if (user.notifyPush) {
    await sendPushToUser(user.id, { title: `התראה: ${ALERT_LABELS[a.type as AlertType] ?? a.type}`, body: c.message, url: `/stocks/${encodeURIComponent(a.symbol)}`, tag: a.id }).catch(() => 0);
  }
  return event;
}

function cooledDown(a: Alert, cooldownMin: number) {
  return !a.lastTriggeredAt || Date.now() - a.lastTriggeredAt.getTime() >= cooldownMin * 60_000;
}

// Cheap, quote-based alerts. Called by the live stream on every tick.
export async function evaluateQuoteAlerts(user: Pick<User, 'id' | 'notifyPush' | 'alertCooldownMin'>, quotes: Record<string, Quote>) {
  const alerts = await db.alert.findMany({ where: { userId: user.id, enabled: true, type: { in: QUOTE_TYPES } } });
  const events: AlertEvent[] = [];
  for (const a of alerts) {
    const q = quotes[a.symbol];
    if (!q || !cooledDown(a, user.alertCooldownMin)) continue;
    const c = checkQuote(a, q);
    if (c?.hit) events.push(await fire(a, user, c));
  }
  return events;
}

// All alert types for all users. Called by background jobs / cron.
export async function evaluateAllAlerts() {
  const alerts = await db.alert.findMany({ where: { enabled: true }, include: { user: { select: { id: true, notifyPush: true, alertCooldownMin: true } } } });
  const due = alerts.filter((a) => cooledDown(a, a.user.alertCooldownMin));
  if (!due.length) return { checked: 0, fired: 0 };
  const symbols = [...new Set(due.filter((a) => QUOTE_TYPES.includes(a.type as AlertType)).map((a) => a.symbol))];
  const { quotes } = await getQuotes(symbols);
  let fired = 0;
  for (const a of due) {
    try {
      const c = QUOTE_TYPES.includes(a.type as AlertType) ? (quotes[a.symbol] ? checkQuote(a, quotes[a.symbol]) : null) : await checkDeep(a);
      if (c?.hit) {
        await fire(a, a.user, c);
        fired++;
      }
    } catch {
      // provider error for one symbol must not block the others
    }
  }
  return { checked: due.length, fired };
}
