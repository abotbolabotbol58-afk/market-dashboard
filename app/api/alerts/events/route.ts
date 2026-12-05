import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { json, parseBody, route } from '@/lib/http';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const user = await requireUser();
  const sp = new URL(req.url).searchParams;
  const cursor = sp.get('cursor');
  const limit = Math.min(100, Math.max(1, Number(sp.get('limit') ?? 30) || 30));
  const [rows, unread] = await Promise.all([
    db.alertEvent.findMany({
      where: { userId: user.id },
      orderBy: [{ triggeredAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    db.alertEvent.count({ where: { userId: user.id, read: false } }),
  ]);
  const items = rows.slice(0, limit);
  return json({ items, unread, nextCursor: rows.length > limit ? items[items.length - 1].id : null });
});

// Mark events as read: { ids: [...] } or { all: true }.
export const PATCH = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, z.object({ ids: z.array(z.string().max(40)).max(500).optional(), all: z.boolean().optional() }));
  const where = body.all ? { userId: user.id } : { userId: user.id, id: { in: body.ids ?? [] } };
  await db.alertEvent.updateMany({ where, data: { read: true } });
  return json({ ok: true });
});
