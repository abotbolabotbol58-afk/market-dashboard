import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { json, route } from '@/lib/http';
import { computeRegime } from '@/lib/market';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  const withHistory = new URL(req.url).searchParams.get('history') === '1';
  const regime = await computeRegime();
  const history = withHistory
    ? await db.marketSnapshot.findMany({
        orderBy: { createdAt: 'desc' },
        take: 96,
        select: { createdAt: true, regime: true, score: true, strength: true, breadth: true, vix: true },
      })
    : [];
  return json({ regime, history });
});
