import type { Prisma } from '@prisma/client';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { ensureDefaults } from '@/lib/defaults';
import { env } from '@/lib/env';
import { json, route } from '@/lib/http';
import { normalizeSymbol, tickersToField } from '@/lib/symbols';
import { xEnabled } from '@/lib/x';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  await ensureDefaults();
  const sp = new URL(req.url).searchParams;
  const limit = Math.min(50, Math.max(1, Number(sp.get('limit') ?? 20) || 20));
  const cursor = sp.get('cursor');
  const ticker = normalizeSymbol(sp.get('ticker') ?? '');
  const sentiment = sp.get('sentiment');
  const account = (sp.get('account') ?? '').replace(/^@/, '').trim();
  const importance = sp.get('importance');

  const where: Prisma.XPostWhereInput = {};
  if (ticker) where.tickers = { contains: tickersToField([ticker]) };
  if (sentiment && ['positive', 'negative', 'neutral'].includes(sentiment)) where.sentimentLabel = sentiment;
  if (importance && ['high', 'medium', 'low'].includes(importance)) where.importance = importance;
  if (/^[A-Za-z0-9_]{1,15}$/.test(account)) where.account = { username: account };

  const rows = await db.xPost.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const items = rows.slice(0, limit);
  const [job, mirrorsJob, mirrorAccounts] = await Promise.all([
    db.jobState.findUnique({ where: { key: 'x' } }),
    db.jobState.findUnique({ where: { key: 'mirrors' } }),
    db.xAccount.count({ where: { enabled: true, OR: [{ blueskyHandle: { not: null } }, { telegramChannel: { not: null } }] } }),
  ]);
  return json({
    items,
    nextCursor: rows.length > limit ? items[items.length - 1].id : null,
    enabled: xEnabled(),
    refreshMinutes: env.xRefreshMinutes,
    job,
    mirrorsJob,
    mirrorAccounts,
  });
});
