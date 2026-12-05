import 'server-only';
import { cached, fetchWithTimeout } from '../cache';
import { env } from '../env';

export interface FinnhubNews {
  category: string;
  datetime: number;
  headline: string;
  id: number;
  related: string;
  source: string;
  summary: string;
  url: string;
}

export const finnhubEnabled = () => env.finnhubKey.length > 0;

async function fh<T>(path: string): Promise<T> {
  const res = await fetchWithTimeout(`https://finnhub.io/api/v1${path}`, {
    headers: { 'X-Finnhub-Token': env.finnhubKey, Accept: 'application/json' },
  });
  if (res.status === 401 || res.status === 403) throw new Error('Finnhub: מפתח API לא תקין');
  if (res.status === 429) throw new Error('Finnhub: חריגה ממגבלת הבקשות');
  if (!res.ok) throw new Error(`Finnhub HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function getProfile(symbol: string): Promise<{ marketCap: number | null; name: string | null; industry: string | null; logo: string | null } | null> {
  if (!finnhubEnabled() || symbol === 'VIX') return null;
  return cached(`fh:profile:${symbol}`, 24 * 3600_000, async () => {
    const p = await fh<{ marketCapitalization?: number; name?: string; finnhubIndustry?: string; logo?: string }>(
      `/stock/profile2?symbol=${encodeURIComponent(symbol)}`,
    );
    if (!p || !p.name) return null;
    return {
      marketCap: p.marketCapitalization ? p.marketCapitalization * 1e6 : null,
      name: p.name ?? null,
      industry: p.finnhubIndustry ?? null,
      logo: p.logo ?? null,
    };
  });
}

export function getGeneralNews(): Promise<FinnhubNews[]> {
  return cached('fh:news:general', 120_000, () => fh<FinnhubNews[]>('/news?category=general'));
}

export function getCompanyNews(symbol: string): Promise<FinnhubNews[]> {
  const to = new Date();
  const from = new Date(Date.now() - 3 * 86400_000);
  const d = (x: Date) => x.toISOString().slice(0, 10);
  return cached(`fh:news:${symbol}`, 300_000, () =>
    fh<FinnhubNews[]>(`/company-news?symbol=${encodeURIComponent(symbol)}&from=${d(from)}&to=${d(to)}`),
  );
}

export async function pingFinnhub(): Promise<void> {
  await fh('/quote?symbol=SPY');
}
