import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { alertUpdateSchema } from '@/lib/validation';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const body = await parseBody(req, alertUpdateSchema);
  const r = await db.alert.updateMany({ where: { id: (await params).id, userId: user.id }, data: body });
  if (!r.count) throw new HttpError(404, 'ההתראה לא נמצאה');
  return json({ ok: true });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  await db.alert.deleteMany({ where: { id: (await params).id, userId: user.id } });
  return json({ ok: true });
});
