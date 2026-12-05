import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, route } from '@/lib/http';
import { analyzeSymbol, sentimentFor } from '@/lib/market';
import { computePrediction } from '@/lib/predict';
import { getProfile } from '@/lib/providers/finnhub';
import { normalizeSymbol, tickersToField } from '@/lib/symbols';

export const dynamic = 'force-dynamic';

export const GET = route<{ params: Promise<{ symbol: string }> }>(async (_req, { params }) => {
  await requireUser();
  const symbol = normalizeSymbol(decodeURIComponent((await params).symbol));
  if (!symbol) throw new HttpError(400, 'סימול לא תקין');
  const like = tickersToField([symbol]);
  const [analysis, prediction, sentiment, profile, news, posts, history] = await Promise.all([
    analyzeSymbol(symbol),
    symbol === 'VIX' ? Promise.resolve(null) : computePrediction(symbol).catch(() => null),
    sentimentFor(symbol),
    getProfile(symbol).catch(() => null),
    db.newsArticle.findMany({ where: { tickers: { contains: like } }, orderBy: { publishedAt: 'desc' }, take: 10 }),
    db.xPost.findMany({ where: { tickers: { contains: like } }, orderBy: { createdAt: 'desc' }, take: 10 }),
    db.prediction.findMany({ where: { symbol }, include: { outcome: true }, orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);
  return json({ ...analysis, prediction, sentiment, profile, news, posts, history });
});
