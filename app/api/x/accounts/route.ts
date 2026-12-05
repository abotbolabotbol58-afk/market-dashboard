import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { ensureDefaults } from '@/lib/defaults';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { requireManager } from '@/lib/users';
import { xAccountSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  await requireUser();
  await ensureDefaults();
  const accounts = await db.xAccount.findMany({ orderBy: { username: 'asc' }, include: { _count: { select: { posts: true } } } });
  return json({ accounts });
});

export const POST = route(async (req) => {
  await requireManager();
  const { username } = await parseBody(req, xAccountSchema);
  const existing = await db.xAccount.findFirst({ where: { username: { equals: username, mode: 'insensitive' } } });
  if (existing) throw new HttpError(409, `@${username} כבר במעקב`);
  const account = await db.xAccount.create({ data: { username } });
  return json({ account }, { status: 201 });
});
