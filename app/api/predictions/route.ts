import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { json, route } from '@/lib/http';
import { predictionStats } from '@/lib/predict';
import { normalizeSymbol } from '@/lib/symbols';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const symbol = normalizeSymbol(sp.get('symbol') ?? '');
  const cursor = sp.get('cursor');
  const limit = Math.min(100, Math.max(1, Number(sp.get('limit') ?? 30) || 30));
  const rows = await db.prediction.findMany({
    where: symbol ? { symbol } : {},
    include: { outcome: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const items = rows.slice(0, limit);
  const [stats, pending] = await Promise.all([predictionStats(), db.prediction.count({ where: { outcome: null } })]);
  return json({ items, nextCursor: rows.length > limit ? items[items.length - 1].id : null, stats, pending });
});
