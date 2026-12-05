import 'server-only';
import type { Prediction, PredictionOutcome } from '@prisma/client';
import { mapLimit } from './cache';
import { db } from './db';
import { analyzeSymbol, computeRegime, sentimentFor } from './market';
import { getDailyCandles } from './providers/yahoo';
import type { MarketRegimeResult, PredictionFactor, PredictionResult, Trend } from './types';

/*
 * Transparent scoring model (not a black box): each factor yields a value in [-1, 1],
 * the weighted mean z is mapped to a probability capped at ~74% because next-day direction
 * is close to a coin flip. Real skill is measured by the outcome tracking below.
 */
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const NY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const NY_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
export const nyDate = (ms: number) => NY.format(new Date(ms));
const nyMinutes = (ms: number) => {
  const [h, m] = NY_HOUR.format(new Date(ms)).split(':').map(Number);
  return h * 60 + m;
};

const TREND_VAL: Record<Trend, number> = { strong_up: 1, up: 0.5, sideways: 0, down: -0.5, strong_down: -1 };

export async function computePrediction(symbol: string, regimeIn?: MarketRegimeResult): Promise<PredictionResult> {
  const [{ quote, technicals: t, dailyCount }, regime, sent, daily] = await Promise.all([
    analyzeSymbol(symbol),
    regimeIn ? Promise.resolve(regimeIn) : computeRegime(),
    sentimentFor(symbol),
    getDailyCandles(symbol, '1y'),
  ]);

  const factors: PredictionFactor[] = [];
  const add = (key: string, label: string, value: number, weight: number, detail: string) =>
    factors.push({ key, label, value: Math.round(clamp(value, -1, 1) * 1000) / 1000, weight, detail });

  const TREND_HE: Record<Trend, string> = { strong_up: 'עלייה חזקה', up: 'עלייה', sideways: 'דשדוש', down: 'ירידה', strong_down: 'ירידה חזקה' };
  add('trend', 'מגמה', TREND_VAL[t.trend], 0.22, TREND_HE[t.trend]);
  add('momentum', 'מומנטום (10 ימים)', t.momentum10 != null ? Math.tanh(t.momentum10 / 5) : 0, 0.13, t.momentum10 != null ? `${t.momentum10.toFixed(2)}%` : '—');
  add('macd', 'MACD Histogram', t.macdHist != null ? (t.macdHist > 0 ? 0.6 : -0.6) : 0, 0.1, t.macdHist != null ? t.macdHist.toFixed(3) : '—');
  let rsiVal = 0;
  if (t.rsi14 != null) rsiVal = t.rsi14 > 70 ? -(t.rsi14 - 70) / 30 : t.rsi14 < 30 ? (30 - t.rsi14) / 30 : (t.rsi14 - 50) / 40;
  add('rsi', 'RSI', rsiVal, 0.1, t.rsi14 != null ? t.rsi14.toFixed(1) : '—');
  const rv = quote.relativeVolume;
  add('volume', 'שקלול Volume', rv != null && rv > 1.3 ? Math.sign(quote.changePct) * Math.min(1, (rv - 1) / 2) : 0, 0.1, rv != null ? `RVOL ${rv.toFixed(2)}` : '—');
  if (t.vwap != null) add('vwap', 'מחיר מול VWAP', t.price > t.vwap ? 0.4 : -0.4, 0.05, t.vwap.toFixed(2));
  add('regime', 'מצב שוק', (regime.score - 50) / 50, 0.15, `${{ risk_on: 'Risk-On', neutral: 'ניטרלי', risk_off: 'Risk-Off' }[regime.regime]} (${regime.score})`);
  add('sentiment', 'Sentiment מ-X וחדשות', sent.score * Math.min(1, sent.count / 5), 0.15, `${sent.score.toFixed(2)} (${sent.count} פריטים)`);

  const wsum = factors.reduce((a, f) => a + f.weight, 0);
  const z = factors.reduce((a, f) => a + f.value * f.weight, 0) / wsum;
  const probUp = clamp(0.5 + 0.25 * Math.tanh(2 * z), 0.01, 0.99);
  const dir = Math.sign(z);
  const agree = factors.filter((f) => Math.abs(f.value) > 0.05 && Math.sign(f.value) === dir).reduce((a, f) => a + f.weight, 0) / wsum;
  const dataQuality = (dailyCount >= 200 ? 1 : dailyCount >= 60 ? 0.8 : 0.5) * (quote.delayed ? 0.85 : 1);
  // Capped at 90%: even full factor agreement is far from certainty for next-day moves.
  const confidence = clamp((agree * 0.6 + Math.min(1, Math.abs(z) * 1.5) * 0.4) * dataQuality * 0.9, 0, 0.9);
  const signal = probUp >= 0.56 && confidence >= 0.45 ? 'bullish' : probUp <= 0.44 && confidence >= 0.45 ? 'bearish' : 'neutral';

  // Base day = last *completed* session. Target = close of the first session after it.
  const now = Date.now();
  const today = nyDate(now);
  const dates = daily.map((c) => nyDate(c.time * 1000));
  const sessionOpenOrPre = quote.marketState === 'pre' || quote.marketState === 'regular';
  const completed = sessionOpenOrPre ? dates.filter((d) => d < today) : dates;
  const tradingDay = completed[completed.length - 1] ?? today;
  // The outcome compares the next close with the base day's close, so the base must be that close
  // (not a pre-market / after-hours price, which would skew the measured accuracy).
  const baseIdx = dates.lastIndexOf(tradingDay);
  const price = baseIdx >= 0 ? daily[baseIdx].close : quote.price;

  return {
    symbol,
    probUp: Math.round(probUp * 1000) / 1000,
    probDown: Math.round((1 - probUp) * 1000) / 1000,
    confidence: Math.round(confidence * 1000) / 1000,
    signal,
    regime: regime.regime,
    technicalScore: t.technicalScore,
    sentimentScore: sent.score,
    factors,
    price,
    tradingDay,
  };
}

export async function createPredictions(symbols: string[]) {
  const regime = await computeRegime();
  let created = 0;
  await mapLimit(
    symbols.filter((s) => s !== 'VIX'),
    3,
    async (symbol) => {
      const p = await computePrediction(symbol, regime);
      const exists = await db.prediction.findUnique({ where: { symbol_tradingDay_horizonDays: { symbol, tradingDay: p.tradingDay, horizonDays: 1 } } });
      if (exists) return;
      await db.prediction.create({
        data: {
          symbol,
          tradingDay: p.tradingDay,
          horizonDays: 1,
          probUp: p.probUp,
          probDown: p.probDown,
          confidence: p.confidence,
          signal: p.signal,
          regime: p.regime,
          technicalScore: p.technicalScore,
          sentimentScore: p.sentimentScore,
          priceAtPrediction: p.price,
          factors: JSON.stringify(p.factors),
        },
      });
      created++;
    },
  );
  return { created };
}

export async function resolveOutcomes() {
  const pending = await db.prediction.findMany({ where: { outcome: null }, take: 500, orderBy: { createdAt: 'asc' } });
  const bySymbol = new Map<string, Prediction[]>();
  for (const p of pending) bySymbol.set(p.symbol, [...(bySymbol.get(p.symbol) ?? []), p]);
  const now = Date.now();
  const today = nyDate(now);
  const afterClose = nyMinutes(now) >= 16 * 60 + 15;
  let resolved = 0;

  await mapLimit([...bySymbol.keys()], 3, async (symbol) => {
    const daily = await getDailyCandles(symbol, '3mo');
    const rows = daily.map((c) => ({ date: nyDate(c.time * 1000), close: c.close }));
    for (const p of bySymbol.get(symbol) ?? []) {
      const target = rows.find((r) => r.date > p.tradingDay);
      if (!target) continue;
      const complete = target.date < today || (target.date === today && afterClose);
      if (!complete) continue;
      const changePct = ((target.close - p.priceAtPrediction) / p.priceAtPrediction) * 100;
      const direction = changePct >= 0 ? 'up' : 'down';
      const predictedUp = p.probUp >= 0.5;
      const saved = await db.predictionOutcome
        .create({ data: { predictionId: p.id, targetDay: target.date, priceAtTarget: target.close, changePct, direction, correct: predictedUp === (direction === 'up') } })
        .then(() => true, () => false); // already resolved by a concurrent run
      if (saved) resolved++;
    }
  });
  return { pending: pending.length, resolved };
}

type Resolved = Prediction & { outcome: PredictionOutcome };

function bucketStats(rows: Resolved[]) {
  const n = rows.length;
  const correct = rows.filter((r) => r.outcome.correct).length;
  const brier = n ? rows.reduce((a, r) => a + (r.probUp - (r.outcome.direction === 'up' ? 1 : 0)) ** 2, 0) / n : null;
  return { count: n, correct, accuracy: n ? correct / n : null, brier };
}

export async function predictionStats() {
  const rows = (await db.prediction.findMany({
    where: { outcome: { isNot: null } },
    include: { outcome: true },
    orderBy: { createdAt: 'asc' },
    take: 10000,
  })) as Resolved[];

  const group = (keyFn: (r: Resolved) => string) => {
    const m = new Map<string, Resolved[]>();
    for (const r of rows) m.set(keyFn(r), [...(m.get(keyFn(r)) ?? []), r]);
    return [...m.entries()].map(([key, list]) => ({ key, ...bucketStats(list) }));
  };

  const confBucket = (c: number) => (c < 0.4 ? 'נמוך (<40%)' : c < 0.6 ? 'בינוני (40-60%)' : 'גבוה (60%+)');
  const week = (d: Date) => {
    const x = new Date(d);
    x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
    return x.toISOString().slice(0, 10);
  };

  const calBuckets = [0.5, 0.55, 0.6, 0.65, 0.7];
  const calibration = calBuckets.map((lo, i) => {
    const hi = calBuckets[i + 1] ?? 1.01;
    const list = rows.filter((r) => {
      const p = Math.max(r.probUp, r.probDown);
      return p >= lo && p < hi;
    });
    const avgPredicted = list.length ? list.reduce((a, r) => a + Math.max(r.probUp, r.probDown), 0) / list.length : null;
    return { range: `${Math.round(lo * 100)}-${Math.round(Math.min(hi, 1) * 100)}%`, count: list.length, avgPredicted, hitRate: list.length ? list.filter((r) => r.outcome.correct).length / list.length : null };
  });

  return {
    overall: bucketStats(rows),
    byConfidence: group((r) => confBucket(r.confidence)),
    byRegime: group((r) => r.regime),
    bySignal: group((r) => r.signal),
    overTime: group((r) => week(r.createdAt)),
    calibration,
  };
}
