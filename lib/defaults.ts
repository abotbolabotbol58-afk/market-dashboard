import 'server-only';
import { db } from './db';

export const DEFAULT_X_ACCOUNTS = [
  'NickTimiraos', 'KevRGordon', 'LizAnnSonders', 'MikeZaccardi', 'bluekurtic', 'KobeissiLetter', 'RyanDetrick',
  'charliebilello', 'EWhispers', 'DeItaOne', 'AIStocksAvvy', 'WallStEngine', 'LiveSquawk', 'StockMktNewz',
  'sawyermerritt', 'elonmusk', 'jimcramer', 'galitbennaim', 'ericbalchunas', 'trendspider',
];

// Free mirrors verified active (Oct 2026): same person posting on Bluesky / public Telegram.
export const DEFAULT_MIRRORS: Record<string, { blueskyHandle?: string; telegramChannel?: string }> = {
  NickTimiraos: { blueskyHandle: 'nicktimiraos.bsky.social' },
  MikeZaccardi: { blueskyHandle: 'mikezaccardi.bsky.social' },
  LiveSquawk: { blueskyHandle: 'livesquawknews.bsky.social' },
  trendspider: { blueskyHandle: 'trendspider.com' },
  DeItaOne: { telegramChannel: 'WalterBloomberg' },
  KobeissiLetter: { telegramChannel: 'thekobeissiletter' },
};

// Accounts that post terse headline-style "breaking" items.
export const BREAKING_ACCOUNTS = new Set(['deitaone', 'livesquawk', 'wallstengine', 'stockmktnewz', 'kobeissiletter']);

export const DEFAULT_YOUTUBE_VIDEO = 'FCgb-IOz-y4';

export const DEFAULT_WATCHLIST = ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'AMZN'];

let ensured = false;
export async function ensureDefaults() {
  if (ensured) return;
  const [xCount, ytCount] = await Promise.all([db.xAccount.count(), db.youTubeSource.count()]);
  if (xCount === 0) {
    for (const username of DEFAULT_X_ACCOUNTS) {
      await db.xAccount.upsert({ where: { username }, update: {}, create: { username } });
    }
  }
  // Fill in free mirrors for existing accounts that have none yet (never overwrites admin edits).
  for (const [username, m] of Object.entries(DEFAULT_MIRRORS)) {
    await db.xAccount.updateMany({ where: { username, blueskyHandle: null, telegramChannel: null }, data: m });
  }
  if (ytCount === 0) {
    await db.youTubeSource.upsert({
      where: { videoId: DEFAULT_YOUTUBE_VIDEO },
      update: {},
      create: { videoId: DEFAULT_YOUTUBE_VIDEO, url: `https://www.youtube.com/watch?v=${DEFAULT_YOUTUBE_VIDEO}` },
    });
  }
  ensured = true;
}
