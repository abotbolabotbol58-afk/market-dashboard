'use client';
import { useEffect, useState } from 'react';
import useSWRInfinite from 'swr/infinite';

export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// Cursor-paginated feed (news, X posts, alert events, predictions).
export function useFeed<T>(baseUrl: string, params: Record<string, string>, refreshInterval = 0) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '')).toString();
  const sep = baseUrl.includes('?') ? '&' : '?';
  const res = useSWRInfinite<{ items: T[]; nextCursor: string | null } & Record<string, unknown>>(
    (i, prev) => {
      if (prev && !prev.nextCursor) return null;
      const cursor = i === 0 ? '' : `&cursor=${encodeURIComponent(prev?.nextCursor ?? '')}`;
      return `${baseUrl}${sep}${qs}${cursor}`;
    },
    { refreshInterval, revalidateFirstPage: true },
  );
  const pages = res.data ?? [];
  const items = pages.flatMap((p) => p.items);
  const hasMore = !!pages[pages.length - 1]?.nextCursor;
  const loadingMore = res.isLoading || (res.size > 0 && typeof res.data?.[res.size - 1] === 'undefined');
  return { ...res, items, first: pages[0], hasMore, loadingMore, loadMore: () => res.setSize(res.size + 1) };
}
