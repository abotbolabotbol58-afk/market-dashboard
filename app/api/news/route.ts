import type { Prisma } from '@prisma/client';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { json, route } from '@/lib/http';
import { normalizeSymbol, tickersToField } from '@/lib/symbols';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const limit = Math.min(50, Math.max(1, Number(sp.get('limit') ?? 20) || 20));
  const cursor = sp.get('cursor');
  const ticker = normalizeSymbol(sp.get('ticker') ?? '');
  const sentiment = sp.get('sentiment');
  const importance = sp.get('importance');
  const q = (sp.get('q') ?? '').trim().slice(0, 80);

  const where: Prisma.NewsArticleWhereInput = {};
  if (ticker) where.tickers = { contains: tickersToField([ticker]) };
  if (sentiment && ['positive', 'negative', 'neutral'].includes(sentiment)) where.sentimentLabel = sentiment;
  if (importance && ['high', 'medium', 'low'].includes(importance)) where.importance = importance;
  if (q) where.OR = [{ headline: { contains: q, mode: 'insensitive' } }, { summary: { contains: q, mode: 'insensitive' } }];

  const rows = await db.newsArticle.findMany({
    where,
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const items = rows.slice(0, limit);
  const job = await db.jobState.findUnique({ where: { key: 'news' } });
  return json({ items, nextCursor: rows.length > limit ? items[items.length - 1].id : null, job });
});
