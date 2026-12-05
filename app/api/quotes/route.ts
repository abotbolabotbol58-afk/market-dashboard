import { requireUser } from '@/lib/auth';
import { HttpError, json, route } from '@/lib/http';
import { getQuotes } from '@/lib/market';
import { parseSymbolList } from '@/lib/symbols';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  const symbols = parseSymbolList(new URL(req.url).searchParams.get('symbols'));
  if (!symbols.length) throw new HttpError(400, 'חסר פרמטר symbols');
  const data = await getQuotes(symbols);
  return json({ ...data, serverTime: Date.now() });
});
