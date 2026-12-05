// Pure technical-analysis functions (shared by server and client).
// Every series function returns an array aligned with the input (null where not enough data).
import type { Candle, Technicals, Trend } from './types';

export type Series = (number | null)[];

export function sma(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

// Wilder's RSI.
export function rsi(closes: number[], period = 14): Series {
  const out: Series = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgG = gain / period;
  let avgL = loss / period;
  out[period] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgG = (avgG * (period - 1) + Math.max(d, 0)) / period;
    avgL = (avgL * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  }
  return out;
}

export function macd(closes: number[], fast = 12, slow = 26, signal = 9) {
  const ef = ema(closes, fast);
  const es = ema(closes, slow);
  const line: Series = closes.map((_, i) => (ef[i] != null && es[i] != null ? (ef[i] as number) - (es[i] as number) : null));
  const firstIdx = line.findIndex((v) => v != null);
  const sig: Series = new Array(closes.length).fill(null);
  if (firstIdx >= 0) {
    const compact = line.slice(firstIdx) as number[];
    const s = ema(compact, signal);
    for (let i = 0; i < s.length; i++) sig[firstIdx + i] = s[i];
  }
  const hist: Series = line.map((v, i) => (v != null && sig[i] != null ? v - (sig[i] as number) : null));
  return { line, signal: sig, hist };
}

export function atr(candles: Candle[], period = 14): Series {
  const out: Series = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const tr = candles.map((c, i) =>
    i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - candles[i - 1].close), Math.abs(c.low - candles[i - 1].close)),
  );
  let prev = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  out[period] = prev;
  for (let i = period + 1; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

// VWAP that resets at every new trading day (dayKey derived from exchange-local time).
export function vwap(candles: Candle[], gmtoffset = 0): Series {
  const out: Series = new Array(candles.length).fill(null);
  let day = '';
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const d = new Date((c.time + gmtoffset) * 1000).toISOString().slice(0, 10);
    if (d !== day) {
      day = d;
      pv = 0;
      vol = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    pv += typical * c.volume;
    vol += c.volume;
    out[i] = vol > 0 ? pv / vol : typical;
  }
  return out;
}

export function rateOfChange(closes: number[], period = 10): number | null {
  if (closes.length <= period) return null;
  const prev = closes[closes.length - 1 - period];
  return prev ? ((closes[closes.length - 1] - prev) / prev) * 100 : null;
}

// Annualized standard deviation of daily log returns, in %.
export function volatility(closes: number[], period = 20): number | null {
  if (closes.length <= period) return null;
  const rets: number[] = [];
  for (let i = closes.length - period; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

export function last<T>(arr: (T | null)[]): T | null {
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return arr[i];
  return null;
}

export function detectTrend(price: number, sma20: number | null, sma50: number | null, sma200: number | null, roc: number | null): Trend {
  let s = 0;
  if (sma20 != null) s += price > sma20 ? 1 : -1;
  if (sma50 != null) s += price > sma50 ? 1 : -1;
  if (sma200 != null) s += price > sma200 ? 1 : -1;
  if (sma50 != null && sma200 != null) s += sma50 > sma200 ? 1 : -1;
  if (roc != null) s += roc > 2 ? 1 : roc < -2 ? -1 : 0;
  if (s >= 4) return 'strong_up';
  if (s >= 2) return 'up';
  if (s <= -4) return 'strong_down';
  if (s <= -2) return 'down';
  return 'sideways';
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Computes the latest technical readings from daily candles.
 * relativeVolume and vwap are supplied by the caller (they need intraday context).
 */
export function computeTechnicals(daily: Candle[], extra: { price?: number; relativeVolume?: number | null; vwap?: number | null } = {}): Technicals {
  const closes = daily.map((c) => c.close);
  const price = extra.price ?? closes[closes.length - 1] ?? 0;
  const s20 = last(sma(closes, 20));
  const s50 = last(sma(closes, 50));
  const s200 = last(sma(closes, 200));
  const e20 = last(ema(closes, 20));
  const r = last(rsi(closes, 14));
  const m = macd(closes);
  const a = last(atr(daily, 14));
  const roc = rateOfChange(closes, 10);
  const vol = volatility(closes, 20);
  const trend = detectTrend(price, s20, s50, s200, roc);

  // Technical score 0..100: weighted blend of trend, momentum and oscillators.
  let score = 50;
  const trendPts: Record<Trend, number> = { strong_up: 20, up: 10, sideways: 0, down: -10, strong_down: -20 };
  score += trendPts[trend];
  if (r != null) score += r > 75 ? -6 : r < 25 ? 6 : clamp((r - 50) / 2.5, -8, 8);
  const hist = last(m.hist);
  const histPrev = m.hist.length > 1 ? m.hist[m.hist.length - 2] : null;
  if (hist != null) score += hist > 0 ? 6 : -6;
  if (hist != null && histPrev != null) score += hist > histPrev ? 4 : -4;
  if (roc != null) score += clamp(roc, -8, 8);
  if (extra.vwap != null && price) score += price > extra.vwap ? 3 : -3;

  return {
    price,
    rsi14: r,
    macd: last(m.line),
    macdSignal: last(m.signal),
    macdHist: hist,
    ema20: e20,
    sma20: s20,
    sma50: s50,
    sma200: s200,
    atr14: a,
    atrPct: a != null && price ? (a / price) * 100 : null,
    vwap: extra.vwap ?? null,
    momentum10: roc,
    volatility20: vol,
    relativeVolume: extra.relativeVolume ?? null,
    trend,
    technicalScore: Math.round(clamp(score, 0, 100)),
  };
}
