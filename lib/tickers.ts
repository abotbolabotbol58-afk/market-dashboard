// Detects stock tickers in free text: $CASHTAGS always, bare symbols only if they are "known".
const STOP = new Set([
  'A', 'I', 'AI', 'ALL', 'AN', 'ARE', 'AT', 'BE', 'BIG', 'CAN', 'CEO', 'CFO', 'DD', 'EPS', 'ET', 'EU', 'FOR', 'GDP', 'GO', 'HAS',
  'IN', 'IS', 'IT', 'NEW', 'NOW', 'ON', 'ONE', 'OR', 'OUT', 'PM', 'SEC', 'SO', 'THE', 'TO', 'UK', 'UP', 'US', 'USA', 'USD',
  'YOY', 'QOQ', 'IPO', 'ETF', 'FED', 'CPI', 'PPI', 'PCE', 'ATH', 'API', 'EV', 'OK', 'TV', 'VS', 'WSJ', 'CNBC', 'FOMC', 'BREAKING',
]);

const ALIASES: Record<string, string> = {
  'S&P 500': 'SPY', 'S&P500': 'SPY', NASDAQ: 'QQQ', 'RUSSELL 2000': 'IWM', 'SMALL CAPS': 'IWM', 'VIX': 'VIX',
  TESLA: 'TSLA', NVIDIA: 'NVDA', APPLE: 'AAPL', MICROSOFT: 'MSFT', AMAZON: 'AMZN', ALPHABET: 'GOOGL', GOOGLE: 'GOOGL',
  META: 'META', NETFLIX: 'NFLX', 'BROADCOM': 'AVGO', PALANTIR: 'PLTR',
};

export function extractTickers(text: string, known: Set<string> = new Set()): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\$([A-Za-z]{1,6}(?:\.[A-Za-z])?)\b/g)) {
    const s = m[1].toUpperCase();
    if (!/^\d/.test(s)) found.add(s);
  }
  // Upper-case hashtags used as tickers (#XOM #CVX), common on Bluesky.
  for (const m of text.matchAll(/#([A-Z]{1,5})\b/g)) {
    if (!STOP.has(m[1])) found.add(m[1]);
  }
  const upper = text.toUpperCase();
  for (const [alias, sym] of Object.entries(ALIASES)) {
    if (new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(upper)) found.add(sym);
  }
  if (known.size) {
    for (const m of text.matchAll(/\b([A-Z]{2,5})\b/g)) {
      const s = m[1];
      if (known.has(s) && !STOP.has(s)) found.add(s);
    }
  }
  return [...found].slice(0, 12);
}
