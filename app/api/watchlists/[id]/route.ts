import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { watchlistUpdateSchema } from '@/lib/validation';
import { ownedWatchlist } from '@/lib/watchlists';

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const wl = await ownedWatchlist(user.id, (await params).id);
  const body = await parseBody(req, watchlistUpdateSchema);
  const updated = await db.watchlist.update({ where: { id: wl.id }, data: body });
  return json({ watchlist: updated });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const wl = await ownedWatchlist(user.id, (await params).id);
  const count = await db.watchlist.count({ where: { userId: user.id } });
  if (count <= 1) throw new HttpError(400, 'לא ניתן למחוק את הרשימה האחרונה');
  await db.watchlist.delete({ where: { id: wl.id } });
  if (user.defaultWatchlistId === wl.id) {
    const next = await db.watchlist.findFirst({ where: { userId: user.id }, orderBy: { position: 'asc' } });
    await db.user.update({ where: { id: user.id }, data: { defaultWatchlistId: next?.id ?? null } });
  }
  return json({ ok: true });
});
