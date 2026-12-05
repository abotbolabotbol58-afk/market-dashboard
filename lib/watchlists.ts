import 'server-only';
import { db } from './db';
import { HttpError } from './http';

export async function ownedWatchlist(userId: string, id: string) {
  const wl = await db.watchlist.findFirst({ where: { id, userId } });
  if (!wl) throw new HttpError(404, 'רשימת המעקב לא נמצאה');
  return wl;
}

export function listWatchlists(userId: string) {
  return db.watchlist.findMany({
    where: { userId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    include: { items: { orderBy: [{ position: 'asc' }, { addedAt: 'asc' }] } },
  });
}
