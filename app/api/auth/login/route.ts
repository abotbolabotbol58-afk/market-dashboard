import { checkLoginRate, createSession, publicUser, verifyPassword } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { credentialsSchema } from '@/lib/validation';

export const POST = route(async (req) => {
  const body = await parseBody(req, credentialsSchema.pick({ email: true, password: true }));
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  checkLoginRate(`${ip}:${body.email}`);
  const user = await db.user.findUnique({ where: { email: body.email } });
  if (!user || !(await verifyPassword(body.password, user.passwordHash))) throw new HttpError(401, 'אימייל או סיסמה שגויים');
  await createSession(user.id);
  return json({ user: publicUser(user) });
});
