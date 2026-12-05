import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { getQuote } from '@/lib/providers/yahoo';
import { itemAddSchema, itemsReorderSchema } from '@/lib/validation';
import { ownedWatchlist } from '@/lib/watchlists';

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const wl = await ownedWatchlist(user.id, (await params).id);
  const { symbol } = await parseBody(req, itemAddSchema);
  const count = await db.watchlistItem.count({ where: { watchlistId: wl.id } });
  if (count >= 100) throw new HttpError(400, 'מקסימום 100 מניות ברשימה');
  if (await db.watchlistItem.findUnique({ where: { watchlistId_symbol: { watchlistId: wl.id, symbol } } })) {
    throw new HttpError(409, `${symbol} כבר ברשימה`);
  }
  await getQuote(symbol); // throws 404 if the symbol does not exist
  const item = await db.watchlistItem.create({ data: { watchlistId: wl.id, symbol, position: count } });
  return json({ item }, { status: 201 });
});

// Reorder: body.symbols is the full new order.
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  const wl = await ownedWatchlist(user.id, (await params).id);
  const { symbols } = await parseBody(req, itemsReorderSchema);
  await db.$transaction(
    symbols.map((symbol, position) => db.watchlistItem.updateMany({ where: { watchlistId: wl.id, symbol }, data: { position } })),
  );
  return json({ ok: true });
});
