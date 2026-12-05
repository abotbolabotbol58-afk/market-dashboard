import { hashPassword } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { isOwner, requireOwner } from '@/lib/users';
import { credentialsSchema } from '@/lib/validation';

type Ctx = { params: Promise<{ id: string }> };

async function target(id: string) {
  const u = await db.user.findUnique({ where: { id } });
  if (!u) throw new HttpError(404, 'המשתמש לא נמצא');
  return u;
}

// Reset password: sets a new one and signs the user out everywhere.
export const PATCH = route<Ctx>(async (req, { params }) => {
  await requireOwner();
  const u = await target((await params).id);
  const { password } = await parseBody(req, credentialsSchema.pick({ password: true }));
  await db.$transaction([
    db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(password) } }),
    db.session.deleteMany({ where: { userId: u.id } }),
  ]);
  return json({ ok: true });
});

// Remove user: deletes the account and all its data (sessions, watchlists, alerts, push devices).
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const me = await requireOwner();
  const u = await target((await params).id);
  if (u.id === me.id || isOwner(u)) throw new HttpError(400, 'לא ניתן להסיר את חשבון המנהל');
  await db.user.delete({ where: { id: u.id } });
  return json({ ok: true });
});
