import 'server-only';
import { evaluateAllAlerts } from './alerts';
import { db } from './db';
import { runDigests } from './digest';
import { ensureDefaults } from './defaults';
import { env } from './env';
import { runThrottled } from './jobstate';
import { saveMarketSnapshot } from './market';
import { refreshMirrors } from './mirrors';
import { refreshNews } from './news';
import { createPredictions, resolveOutcomes } from './predict';
import { INDEX_SYMBOLS } from './symbols';
import { refreshX } from './x';
import { refreshAllYouTube } from './youtube';

const MIN = 60_000;

export async function trackedSymbols(): Promise<string[]> {
  const items = await db.watchlistItem.findMany({ select: { symbol: true }, distinct: ['symbol'], take: 200 });
  return [...new Set([...INDEX_SYMBOLS, ...items.map((i) => i.symbol)])];
}

export async function runAllJobs(force = false) {
  await ensureDefaults();
  // Scheduled summaries first so they go out on time (cheap when nothing is due).
  const digests = await runDigests().catch((e) => ({ error: (e as Error).message }));
  const symbols = await trackedSymbols();

  const [news, x, mirrors, youtube] = await Promise.all([
    // Intervals sized for the free hosting plan's monthly CPU allowance.
    runThrottled('news', 15 * MIN, () => refreshNews(symbols), force),
    runThrottled('x', env.xRefreshMinutes * MIN, () => refreshX(symbols), force),
    runThrottled('mirrors', 15 * MIN, () => refreshMirrors(symbols), force),
    runThrottled('youtube', 60 * MIN, () => refreshAllYouTube(), force),
  ]);
  const snapshot = await runThrottled('snapshot', 60 * MIN, () => saveMarketSnapshot(), force);
  const predictions = await runThrottled('predictions', 120 * MIN, () => createPredictions(symbols), force);
  const outcomes = await runThrottled('outcomes', 120 * MIN, () => resolveOutcomes(), force);
  const alerts = await runThrottled('alerts', 5 * MIN, () => evaluateAllAlerts(), force);
  const cleanup = await runThrottled('cleanup', 24 * 60 * MIN, () => cleanupOldData(), force);
  return { digests, news, x, mirrors, youtube, snapshot, predictions, outcomes, alerts, cleanup };
}

const DAY = 24 * 60 * MIN;

// Keeps the free database small: old feed items, read alert history and expired sessions.
async function cleanupOldData() {
  const ago = (days: number) => new Date(Date.now() - days * DAY);
  const [news, posts, events, sessions] = await Promise.all([
    db.newsArticle.deleteMany({ where: { publishedAt: { lt: ago(30) } } }),
    db.xPost.deleteMany({ where: { createdAt: { lt: ago(30) } } }),
    db.alertEvent.deleteMany({ where: { triggeredAt: { lt: ago(90) } } }),
    db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
  ]);
  return { news: news.count, posts: posts.count, events: events.count, sessions: sessions.count };
}
