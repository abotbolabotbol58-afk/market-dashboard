import { db } from '@/lib/db';
import { json, route } from '@/lib/http';
import { requireManager } from '@/lib/users';

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  await requireManager();
  await db.youTubeSource.deleteMany({ where: { id: (await params).id } });
  return json({ ok: true });
});
