'use client';
import useSWR from 'swr';
import type { MarketRegimeResult } from './types';

export interface WatchlistDTO {
  id: string;
  name: string;
  position: number;
  items: { id: string; symbol: string; position: number }[];
}

/** The signed-in user's permissions (shared SWR cache with the app shell). */
export function useMe() {
  const { data } = useSWR<{ user: { isOwner?: boolean; canManage?: boolean } | null }>('/api/auth/status');
  return { isOwner: !!data?.user?.isOwner, canManage: !!data?.user?.canManage };
}

export function useWatchlists() {
  return useSWR<{ watchlists: WatchlistDTO[]; defaultWatchlistId: string | null }>('/api/watchlists');
}

export function useRegime(history = false) {
  return useSWR<{ regime: MarketRegimeResult; history: { createdAt: string; regime: string; score: number; strength: number; breadth: number; vix: number | null }[] }>(
    `/api/market${history ? '?history=1' : ''}`,
    { refreshInterval: 60_000 },
  );
}

export function useLatestPredictions(symbols: string[]) {
  const key = symbols.length ? `/api/predictions/latest?symbols=${encodeURIComponent(symbols.join(','))}` : null;
  return useSWR<{ predictions: Record<string, { probUp: number; probDown: number; confidence: number; signal: string; createdAt: string }> }>(key, {
    refreshInterval: 300_000,
  });
}
