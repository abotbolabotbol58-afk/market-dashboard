import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { json, route } from '@/lib/http';
import { parseSymbolList } from '@/lib/symbols';

export const dynamic = 'force-dynamic';

// Latest stored prediction per symbol (cheap; used by watchlist rows).
export const GET = route(async (req) => {
  await requireUser();
  const symbols = parseSymbolList(new URL(req.url).searchParams.get('symbols'), 100);
  const rows = await db.prediction.findMany({
    where: { symbol: { in: symbols } },
    orderBy: { createdAt: 'desc' },
    take: symbols.length * 3,
    select: { symbol: true, probUp: true, probDown: true, confidence: true, signal: true, createdAt: true, tradingDay: true },
  });
  const latest: Record<string, (typeof rows)[number]> = {};
  for (const r of rows) if (!latest[r.symbol]) latest[r.symbol] = r;
  return json({ predictions: latest });
});
