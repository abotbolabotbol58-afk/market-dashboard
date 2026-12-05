import { z } from 'zod';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { requireManager } from '@/lib/users';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  await requireManager();
  const { enabled } = await parseBody(req, z.object({ enabled: z.boolean() }));
  const account = await db.xAccount.update({ where: { id: (await params).id }, data: { enabled } }).catch(() => null);
  if (!account) throw new HttpError(404, 'החשבון לא נמצא');
  return json({ account });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  await requireManager();
  await db.xAccount.deleteMany({ where: { id: (await params).id } });
  return json({ ok: true });
});
