import 'server-only';
import { cached, mapLimit } from './cache';
import { db } from './db';
import { computeTechnicals, last, rsi, sma } from './indicators';
import { getDailyCandles, getIntradayVwapCandles, getQuote } from './providers/yahoo';
import { vwap as vwapSeries } from './indicators';
import { INDEX_SYMBOLS, tickersToField } from './symbols';
import type { IndexStat, MarketRegimeResult, Quote, Technicals, Trend } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export async function getQuotes(symbols: string[]): Promise<{ quotes: Record<string, Quote>; failed: string[] }> {
  const results = await mapLimit(symbols, 6, (s) => getQuote(s));
  const quotes: Record<string, Quote> = {};
  const failed: string[] = [];
  results.forEach((q, i) => {
    if (q) quotes[symbols[i]] = { ...q, symbol: symbols[i] };
    else failed.push(symbols[i]);
  });
  return { quotes, failed };
}

export interface SymbolAnalysis {
  quote: Quote;
  technicals: Technicals;
  dailyCount: number;
}

export function analyzeSymbol(symbol: string): Promise<SymbolAnalysis> {
  return cached(`analysis:${symbol}`, 60_000, async () => {
    const [quote, daily] = await Promise.all([getQuote(symbol), getDailyCandles(symbol, '1y')]);
    let vw: number | null = null;
    if (symbol !== 'VIX') {
      try {
        const intra = await getIntradayVwapCandles(symbol);
        vw = last(vwapSeries(intra.candles, intra.gmtoffset));
      } catch {
        vw = null;
      }
    }
    const technicals = computeTechnicals(daily, { price: quote.price, relativeVolume: quote.relativeVolume, vwap: vw });
    return { quote, technicals, dailyCount: daily.length };
  });
}

// Confidence-weighted average sentiment of X posts + news mentioning the symbol.
export async function sentimentFor(symbol: string, hours = 48): Promise<{ score: number; count: number; xCount: number; newsCount: number }> {
  const since = new Date(Date.now() - hours * 3600_000);
  const like = tickersToField([symbol]);
  const [posts, news] = await Promise.all([
    db.xPost.findMany({ where: { tickers: { contains: like }, createdAt: { gte: since } }, select: { sentiment: true, sentimentConfidence: true }, take: 300 }),
    db.newsArticle.findMany({ where: { tickers: { contains: like }, publishedAt: { gte: since } }, select: { sentiment: true, sentimentConfidence: true }, take: 300 }),
  ]);
  const all = [...posts, ...news].filter((x) => x.sentimentConfidence > 0);
  const wsum = all.reduce((a, x) => a + x.sentimentConfidence, 0);
  const score = wsum ? all.reduce((a, x) => a + x.sentiment * x.sentimentConfidence, 0) / wsum : 0;
  return { score: Math.round(score * 1000) / 1000, count: all.length, xCount: posts.length, newsCount: news.length };
}

const TREND_HE: Record<Trend, string> = { strong_up: 'עלייה חזקה', up: 'עלייה', sideways: 'דשדוש', down: 'ירידה', strong_down: 'ירידה חזקה' };
const TREND_PTS: Record<Trend, number> = { strong_up: 15, up: 8, sideways: 0, down: -8, strong_down: -15 };

export function computeRegime(): Promise<MarketRegimeResult> {
  return cached('market:regime', 60_000, async () => {
    const syms = [...INDEX_SYMBOLS];
    const [dailies, { quotes }] = await Promise.all([mapLimit(syms, 5, (s) => getDailyCandles(s, '1y')), getQuotes(syms)]);

    const ret20 = (closes: number[], price: number) => (closes.length > 21 ? (price / closes[closes.length - 21] - 1) * 100 : null);
    const raw = syms.map((s, i) => {
      const d = dailies[i] ?? [];
      const closes = d.map((c) => c.close);
      const price = quotes[s]?.price ?? closes[closes.length - 1] ?? 0;
      const t = computeTechnicals(d, { price });
      return {
        symbol: s,
        price,
        changePct: quotes[s]?.changePct ?? 0,
        sma50: last(sma(closes, 50)),
        sma200: last(sma(closes, 200)),
        rsi14: last(rsi(closes, 14)),
        return20: ret20(closes, price),
        trend: t.trend,
        closes,
      };
    });
    const spy = raw.find((r) => r.symbol === 'SPY');
    const indices: IndexStat[] = raw.map((r) => ({
      symbol: r.symbol,
      price: r.price,
      changePct: r.changePct,
      sma50: r.sma50,
      sma200: r.sma200,
      rsi14: r.rsi14,
      return20: r.return20,
      rsVsSpy20: r.symbol !== 'SPY' && r.symbol !== 'VIX' && r.return20 != null && spy?.return20 != null ? r.return20 - spy.return20 : null,
      trend: r.trend,
    }));
    const equity = indices.filter((x) => x.symbol !== 'VIX');
    const get = (s: string) => indices.find((x) => x.symbol === s);

    // Breadth proxy: share of index ETFs above their 50/200-day averages + equal-weight vs cap-weight.
    let checks = 0;
    let passed = 0;
    for (const x of equity) {
      if (x.sma50 != null) (checks++, x.price > x.sma50 && passed++);
      if (x.sma200 != null) (checks++, x.price > x.sma200 && passed++);
    }
    const rspRs = get('RSP')?.rsVsSpy20 ?? 0;
    const breadth = Math.round((checks ? (passed / checks) * 70 : 35) + 30 * clamp((rspRs + 3) / 6, 0, 1));

    const vix = quotes.VIX?.price ?? get('VIX')?.price ?? null;
    const vixState = vix == null ? 'unknown' : vix < 15 ? 'low' : vix < 20 ? 'normal' : vix < 30 ? 'elevated' : 'high';
    const vixCloses = raw.find((r) => r.symbol === 'VIX')?.closes ?? [];
    const vix5 = vixCloses.length > 6 && vix != null ? (vix / vixCloses[vixCloses.length - 6] - 1) * 100 : null;

    const momVals = ['SPY', 'QQQ', 'IWM'].map((s) => get(s)?.return20).filter((v): v is number => v != null);
    const momentum = momVals.length ? momVals.reduce((a, b) => a + b, 0) / momVals.length : null;

    const factors: MarketRegimeResult['factors'] = [];
    let score = 50;
    const spyTrend = get('SPY')?.trend ?? 'sideways';
    factors.push({ label: 'מגמת S&P 500', value: TREND_HE[spyTrend], effect: TREND_PTS[spyTrend] });
    const qqqTrend = get('QQQ')?.trend ?? 'sideways';
    factors.push({ label: 'מגמת Nasdaq 100', value: TREND_HE[qqqTrend], effect: Math.round(TREND_PTS[qqqTrend] / 2) });
    const breadthEff = Math.round((breadth - 50) * 0.3);
    factors.push({ label: 'רוחב שוק (Breadth)', value: `${breadth}/100`, effect: breadthEff });
    const vixEff = { low: 10, normal: 3, elevated: -8, high: -15, unknown: 0 }[vixState] + (vix5 != null && vix5 > 15 ? -5 : vix5 != null && vix5 < -15 ? 3 : 0);
    factors.push({ label: 'תנודתיות (VIX)', value: vix != null ? vix.toFixed(2) : '—', effect: vixEff });
    const momEff = momentum != null ? Math.round(clamp(momentum * 2, -10, 10)) : 0;
    factors.push({ label: 'מומנטום 20 יום', value: momentum != null ? `${momentum.toFixed(2)}%` : '—', effect: momEff });
    const iwmRs = get('IWM')?.rsVsSpy20 ?? 0;
    const appetiteEff = (iwmRs > 0 ? 3 : -2) + ((get('QQQ')?.rsVsSpy20 ?? 0) > 0 ? 2 : -1);
    factors.push({ label: 'תיאבון לסיכון (IWM/QQQ מול SPY)', value: `${iwmRs.toFixed(2)}%`, effect: appetiteEff });
    for (const f of factors) score += f.effect;
    score = Math.round(clamp(score, 0, 100));

    return {
      regime: score >= 60 ? 'risk_on' : score <= 40 ? 'risk_off' : 'neutral',
      score,
      strength: Math.round(Math.min(100, Math.abs(score - 50) * 2)),
      breadth,
      vix,
      vixState,
      momentum,
      factors,
      indices,
      computedAt: Date.now(),
    } satisfies MarketRegimeResult;
  });
}

export async function saveMarketSnapshot() {
  const r = await computeRegime();
  await db.marketSnapshot.create({
    data: { regime: r.regime, score: r.score, strength: r.strength, breadth: r.breadth, vix: r.vix, data: JSON.stringify(r) },
  });
  const cutoff = new Date(Date.now() - 90 * 86400_000);
  await db.marketSnapshot.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return { regime: r.regime, score: r.score };
}
