// Shared (client + server) symbol helpers.
export const INDEX_SYMBOLS = ['SPY', 'QQQ', 'IWM', 'RSP', 'VIX'] as const;

export const INDEX_NAMES: Record<string, string> = {
  SPY: 'S&P 500',
  QQQ: 'Nasdaq 100',
  IWM: 'Russell 2000',
  RSP: 'S&P 500 Equal Weight',
  VIX: 'מדד הפחד (VIX)',
};

const SYMBOL_RE = /^\^?[A-Z0-9][A-Z0-9.\-=]{0,14}$/;

export function normalizeSymbol(raw: string): string | null {
  const s = String(raw ?? '').trim().toUpperCase().replace(/^\$/, '');
  if (!s) return null;
  const mapped = s === '^VIX' ? 'VIX' : s;
  return SYMBOL_RE.test(mapped) ? mapped : null;
}

// Display symbol -> Yahoo Finance symbol.
export function toYahoo(sym: string): string {
  if (sym === 'VIX') return '^VIX';
  if (/^[A-Z]+\.[A-Z]$/.test(sym)) return sym.replace('.', '-'); // BRK.B -> BRK-B
  return sym;
}

export function fromYahoo(sym: string): string {
  if (sym === '^VIX') return 'VIX';
  if (/^[A-Z]+-[A-Z]$/.test(sym)) return sym.replace('-', '.');
  return sym;
}

export function parseSymbolList(raw: string | null | undefined, max = 60): string[] {
  if (!raw) return [];
  const set = new Set<string>();
  for (const part of raw.split(',')) {
    const s = normalizeSymbol(part);
    if (s) set.add(s);
    if (set.size >= max) break;
  }
  return [...set];
}

export function tickersToField(tickers: string[]): string {
  return tickers.length ? `,${tickers.join(',')},` : '';
}

export function fieldToTickers(field: string): string[] {
  return field.split(',').filter(Boolean);
}
