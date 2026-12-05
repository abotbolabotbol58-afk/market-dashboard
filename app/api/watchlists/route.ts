import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { watchlistCreateSchema } from '@/lib/validation';
import { listWatchlists } from '@/lib/watchlists';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const user = await requireUser();
  return json({ watchlists: await listWatchlists(user.id), defaultWatchlistId: user.defaultWatchlistId });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const { name } = await parseBody(req, watchlistCreateSchema);
  const count = await db.watchlist.count({ where: { userId: user.id } });
  if (count >= 30) throw new HttpError(400, 'הגעת למקסימום 30 רשימות');
  const wl = await db.watchlist.create({ data: { userId: user.id, name, position: count }, include: { items: true } });
  if (!user.defaultWatchlistId) await db.user.update({ where: { id: user.id }, data: { defaultWatchlistId: wl.id } });
  return json({ watchlist: wl }, { status: 201 });
});
