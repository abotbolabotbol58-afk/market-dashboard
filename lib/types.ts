// Types shared by server and client.
export type MarketState = 'pre' | 'regular' | 'post' | 'closed';

export interface Quote {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  price: number; // regular session price
  previousClose: number;
  change: number;
  changePct: number;
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  avgVolume20: number | null;
  relativeVolume: number | null;
  yearHigh: number | null;
  yearLow: number | null;
  marketCap: number | null;
  marketState: MarketState;
  extPrice: number | null; // pre-market or after-hours price
  extChangePct: number | null;
  extSession: 'pre' | 'post' | null;
  lastTradeTime: number; // unix seconds
  dataAgeSec: number;
  delayed: boolean;
  fetchedAt: number; // unix ms
}

export interface Candle {
  time: number; // unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CandleSeries {
  symbol: string;
  timeframe: string;
  gmtoffset: number;
  candles: Candle[];
  regularStart: number | null;
  regularEnd: number | null;
}

export type Trend = 'strong_up' | 'up' | 'sideways' | 'down' | 'strong_down';

export interface Technicals {
  price: number;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  ema20: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  atr14: number | null;
  atrPct: number | null;
  vwap: number | null;
  momentum10: number | null; // % rate of change
  volatility20: number | null; // annualized %
  relativeVolume: number | null;
  trend: Trend;
  technicalScore: number; // 0..100
}

export type Regime = 'risk_on' | 'neutral' | 'risk_off';

export interface IndexStat {
  symbol: string;
  price: number;
  changePct: number;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  return20: number | null;
  rsVsSpy20: number | null;
  trend: Trend;
}

export interface MarketRegimeResult {
  regime: Regime;
  score: number; // 0..100 (bullishness)
  strength: number; // 0..100 (how pronounced the regime is)
  breadth: number; // 0..100 proxy
  vix: number | null;
  vixState: 'low' | 'normal' | 'elevated' | 'high' | 'unknown';
  momentum: number | null; // avg 20d return %
  factors: { label: string; value: string; effect: number }[];
  indices: IndexStat[];
  computedAt: number;
}

export interface PredictionFactor {
  key: string;
  label: string;
  value: number; // -1..1 contribution direction
  weight: number;
  detail: string;
}

export interface PredictionResult {
  symbol: string;
  probUp: number;
  probDown: number;
  confidence: number;
  signal: 'bullish' | 'bearish' | 'neutral';
  regime: Regime;
  technicalScore: number;
  sentimentScore: number;
  factors: PredictionFactor[];
  price: number;
  tradingDay: string;
}

export const ALERT_TYPES = [
  'price_above',
  'price_below',
  'change_up',
  'change_down',
  'rvol_above',
  'rsi_above',
  'rsi_below',
  'sentiment_above',
  'sentiment_below',
  'news_high',
  'prob_up_above',
  'prob_down_above',
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_LABELS: Record<AlertType, string> = {
  price_above: 'מחיר מעל',
  price_below: 'מחיר מתחת',
  change_up: 'עלייה יומית של לפחות %',
  change_down: 'ירידה יומית של לפחות %',
  rvol_above: 'Relative Volume מעל',
  rsi_above: 'RSI מעל',
  rsi_below: 'RSI מתחת',
  sentiment_above: 'Sentiment מעל (-1 עד 1)',
  sentiment_below: 'Sentiment מתחת (-1 עד 1)',
  news_high: 'חדשה בחשיבות גבוהה',
  prob_up_above: 'הסתברות עלייה מעל %',
  prob_down_above: 'הסתברות ירידה מעל %',
};

export const TIMEFRAMES = ['1D', '5D', '1M', '3M', '6M', '1Y', '5Y'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
