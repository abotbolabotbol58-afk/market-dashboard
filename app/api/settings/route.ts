import { publicUser, requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { pushEnabled } from '@/lib/push';
import { settingsSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const user = await requireUser();
  return json({ user: publicUser(user), pushAvailable: pushEnabled() });
});

export const PATCH = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, settingsSchema);
  if (body.defaultWatchlistId) {
    const wl = await db.watchlist.findFirst({ where: { id: body.defaultWatchlistId, userId: user.id } });
    if (!wl) throw new HttpError(404, 'רשימת המעקב לא נמצאה');
  }
  const updated = await db.user.update({ where: { id: user.id }, data: body });
  return json({ user: publicUser(updated) });
});
