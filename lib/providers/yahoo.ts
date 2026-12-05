import 'server-only';
import { cached, fetchWithTimeout } from '../cache';
import { HttpError } from '../http';
import { fromYahoo, toYahoo } from '../symbols';
import type { Candle, CandleSeries, MarketState, Quote, Timeframe } from '../types';
import { getProfile } from './finnhub';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

/* eslint-disable @typescript-eslint/no-explicit-any */
async function yahooJson(path: string): Promise<any> {
  let lastErr: unknown = new Error('Yahoo unavailable');
  for (const host of HOSTS) {
    try {
      const res = await fetchWithTimeout(host + path, { headers: { 'User-Agent': UA, Accept: 'application/json' } }, 8000);
      if (res.status === 404) {
        const body = await res.json().catch(() => null);
        if (body?.chart?.error) throw new HttpError(404, 'הסימול לא נמצא');
        throw new HttpError(404, 'הסימול לא נמצא');
      }
      if (!res.ok) {
        lastErr = new Error(`Yahoo HTTP ${res.status}`);
        continue;
      }
      return await res.json();
    } catch (e) {
      if (e instanceof HttpError) throw e;
      lastErr = e;
    }
  }
  throw lastErr;
}

interface ChartResult {
  meta: any;
  timestamp?: number[];
  indicators: { quote: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume: (number | null)[] }[] };
}

async function chart(symbol: string, interval: string, range: string, prepost: boolean): Promise<ChartResult> {
  const y = toYahoo(symbol);
  const path = `/v8/finance/chart/${encodeURIComponent(y)}?interval=${interval}&range=${range}&includePrePost=${prepost}`;
  const j = await yahooJson(path);
  if (j?.chart?.error) throw new HttpError(404, `הסימול ${symbol} לא נמצא`);
  const res = j?.chart?.result?.[0];
  if (!res?.meta) throw new HttpError(404, `אין נתונים עבור ${symbol}`);
  return res as ChartResult;
}

function toCandles(res: ChartResult): Candle[] {
  const ts = res.timestamp ?? [];
  const q = res.indicators?.quote?.[0];
  if (!q) return [];
  const out: Candle[] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open[i];
    const h = q.high[i];
    const l = q.low[i];
    const c = q.close[i];
    if (o == null || h == null || l == null || c == null) continue;
    out.push({ time: ts[i], open: o, high: h, low: l, close: c, volume: q.volume[i] ?? 0 });
  }
  return out;
}

const TF: Record<Timeframe, { interval: string; range: string; prepost: boolean; ttl: number }> = {
  '1D': { interval: '5m', range: '1d', prepost: true, ttl: 30_000 },
  '5D': { interval: '15m', range: '5d', prepost: false, ttl: 60_000 },
  '1M': { interval: '60m', range: '1mo', prepost: false, ttl: 300_000 },
  '3M': { interval: '1d', range: '3mo', prepost: false, ttl: 600_000 },
  '6M': { interval: '1d', range: '6mo', prepost: false, ttl: 600_000 },
  '1Y': { interval: '1d', range: '1y', prepost: false, ttl: 600_000 },
  '5Y': { interval: '1wk', range: '5y', prepost: false, ttl: 3600_000 },
};

export function getCandles(symbol: string, timeframe: Timeframe): Promise<CandleSeries> {
  const cfg = TF[timeframe];
  return cached(`y:candles:${symbol}:${timeframe}`, cfg.ttl, async () => {
    const res = await chart(symbol, cfg.interval, cfg.range, cfg.prepost);
    const reg = res.meta.currentTradingPeriod?.regular;
    return {
      symbol,
      timeframe,
      gmtoffset: Number(res.meta.gmtoffset ?? 0),
      candles: toCandles(res),
      regularStart: reg?.start ?? null,
      regularEnd: reg?.end ?? null,
    };
  });
}

export function getDailyCandles(symbol: string, range: '3mo' | '1y' | '2y' = '1y'): Promise<Candle[]> {
  return cached(`y:daily:${symbol}:${range}`, 10 * 60_000, async () => toCandles(await chart(symbol, '1d', range, false)));
}

// Intraday 5-minute regular-session candles for VWAP.
export async function getIntradayVwapCandles(symbol: string): Promise<{ candles: Candle[]; gmtoffset: number }> {
  const s = await getCandles(symbol, '1D');
  const candles =
    s.regularStart != null && s.regularEnd != null
      ? s.candles.filter((c) => c.time >= (s.regularStart as number) && c.time < (s.regularEnd as number))
      : s.candles;
  return { candles, gmtoffset: s.gmtoffset };
}

function marketStateOf(period: any, now: number): MarketState {
  if (!period) return 'closed';
  const inside = (p: any) => p && now >= p.start && now < p.end;
  if (inside(period.regular)) return 'regular';
  if (inside(period.pre)) return 'pre';
  if (inside(period.post)) return 'post';
  return 'closed';
}

async function avgDailyVolume(symbol: string, todayKey: string, gmtoffset: number): Promise<number | null> {
  try {
    const daily = await getDailyCandles(symbol, '3mo');
    const past = daily.filter((c) => new Date((c.time + gmtoffset) * 1000).toISOString().slice(0, 10) !== todayKey);
    const last20 = past.slice(-20).map((c) => c.volume).filter((v) => v > 0);
    if (last20.length < 5) return null;
    return last20.reduce((a, b) => a + b, 0) / last20.length;
  } catch {
    return null;
  }
}

export function getQuote(symbol: string): Promise<Quote> {
  return cached(`y:quote:${symbol}`, 10_000, async () => {
    // 5-minute bars: price comes from meta; the last bar only gives the pre/after-hours price.
    // (1-minute bars were 5x more data to parse on every tick.)
    const res = await chart(symbol, '5m', '1d', true);
    const m = res.meta;
    const candles = toCandles(res);
    const now = Math.floor(Date.now() / 1000);
    const gmtoffset = Number(m.gmtoffset ?? 0);
    const price = Number(m.regularMarketPrice ?? candles[candles.length - 1]?.close ?? 0);
    const previousClose = Number(m.previousClose ?? m.chartPreviousClose ?? price);
    const period = m.currentTradingPeriod;
    const state = marketStateOf(period, now);
    const lastC = candles[candles.length - 1];

    let extSession: 'pre' | 'post' | null = null;
    let extPrice: number | null = null;
    const reg = period?.regular;
    if (state !== 'regular' && lastC && reg) {
      if (lastC.time >= reg.end) extSession = 'post';
      else if (lastC.time < reg.start) extSession = 'pre';
      if (extSession) extPrice = lastC.close;
    }
    // In pre-market Yahoo's regularMarketPrice is the prior close; extended move is vs that price.
    const extChangePct = extPrice != null && price ? ((extPrice - price) / price) * 100 : null;

    const regularTime = Number(m.regularMarketTime ?? lastC?.time ?? now);
    const lastTradeTime = Math.max(regularTime, extSession && lastC ? lastC.time : 0);
    const dataAgeSec = Math.max(0, now - lastTradeTime);

    const todayKey = new Date((regularTime + gmtoffset) * 1000).toISOString().slice(0, 10);
    const [avgVol, profile] = await Promise.all([
      avgDailyVolume(symbol, todayKey, gmtoffset),
      getProfile(symbol).catch(() => null),
    ]);
    const volume = m.regularMarketVolume != null ? Number(m.regularMarketVolume) : null;
    let relativeVolume: number | null = null;
    if (avgVol && volume != null && volume > 0) {
      let frac = 1;
      if (state === 'regular' && reg) frac = Math.min(1, Math.max(0.05, (now - reg.start) / (reg.end - reg.start)));
      relativeVolume = volume / (avgVol * frac);
    }

    const change = price - previousClose;
    return {
      symbol: fromYahoo(String(m.symbol ?? toYahoo(symbol))),
      name: String(m.longName ?? m.shortName ?? profile?.name ?? symbol),
      currency: String(m.currency ?? 'USD'),
      exchange: String(m.fullExchangeName ?? m.exchangeName ?? ''),
      price,
      previousClose,
      change,
      changePct: previousClose ? (change / previousClose) * 100 : 0,
      dayHigh: m.regularMarketDayHigh ?? null,
      dayLow: m.regularMarketDayLow ?? null,
      volume,
      avgVolume20: avgVol,
      relativeVolume,
      yearHigh: m.fiftyTwoWeekHigh ?? null,
      yearLow: m.fiftyTwoWeekLow ?? null,
      marketCap: profile?.marketCap ?? null,
      marketState: state,
      extPrice,
      extChangePct,
      extSession,
      lastTradeTime,
      dataAgeSec,
      delayed: state === 'regular' && dataAgeSec > 300,
      fetchedAt: Date.now(),
    } satisfies Quote;
  });
}

export async function searchSymbols(q: string) {
  const query = q.trim().slice(0, 40);
  if (!query) return [];
  return cached(`y:search:${query.toLowerCase()}`, 3600_000, async () => {
    const j = await yahooJson(`/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0&listsCount=0`);
    const quotes: any[] = j?.quotes ?? [];
    return quotes
      .filter((x) => x?.symbol && ['EQUITY', 'ETF', 'INDEX', 'MUTUALFUND'].includes(String(x.quoteType)))
      .map((x) => ({
        symbol: fromYahoo(String(x.symbol)),
        name: String(x.longname ?? x.shortname ?? x.symbol),
        exchange: String(x.exchDisp ?? x.exchange ?? ''),
        type: String(x.quoteType),
      }));
  });
}
