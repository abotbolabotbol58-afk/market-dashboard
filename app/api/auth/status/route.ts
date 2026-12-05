import { getCurrentUser, publicUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { json, route } from '@/lib/http';
import { canManage, isOwner, registrationOpen } from '@/lib/users';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const [user, count, open] = await Promise.all([getCurrentUser(), db.user.count(), registrationOpen()]);
  return json({ user: user ? { ...publicUser(user), isOwner: isOwner(user), canManage: canManage(user) } : null, registrationOpen: open, firstUser: count === 0 });
});
