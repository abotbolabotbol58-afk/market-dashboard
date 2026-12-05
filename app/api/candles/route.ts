import { requireUser } from '@/lib/auth';
import { HttpError, json, route } from '@/lib/http';
import { getCandles } from '@/lib/providers/yahoo';
import { normalizeSymbol } from '@/lib/symbols';
import { TIMEFRAMES, type Timeframe } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const symbol = normalizeSymbol(sp.get('symbol') ?? '');
  const tf = (sp.get('tf') ?? '1D') as Timeframe;
  if (!symbol) throw new HttpError(400, 'סימול לא תקין');
  if (!TIMEFRAMES.includes(tf)) throw new HttpError(400, 'Timeframe לא תקין');
  return json(await getCandles(symbol, tf));
});
