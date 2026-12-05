import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, route } from '@/lib/http';
import { normalizeSymbol } from '@/lib/symbols';
import { ownedWatchlist } from '@/lib/watchlists';

export const DELETE = route<{ params: Promise<{ id: string; symbol: string }> }>(async (_req, { params }) => {
  const user = await requireUser();
  const p = await params;
  const wl = await ownedWatchlist(user.id, p.id);
  const symbol = normalizeSymbol(decodeURIComponent(p.symbol));
  if (!symbol) throw new HttpError(400, 'סימול לא תקין');
  await db.watchlistItem.deleteMany({ where: { watchlistId: wl.id, symbol } });
  return json({ ok: true });
});
