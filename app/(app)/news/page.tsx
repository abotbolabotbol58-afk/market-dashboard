'use client';
import { useState } from 'react';
import { NewsItem, type NewsDTO } from '@/components/feeds';
import { Icon } from '@/components/Icon';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Segmented, Spinner } from '@/components/ui';
import { api, errMsg, timeAgo, toast } from '@/lib/client';
import { normalizeSymbol } from '@/lib/symbols';
import { useDebounced, useFeed } from '@/lib/useFeed';

export default function NewsPage() {
  const [ticker, setTicker] = useState('');
  const [q, setQ] = useState('');
  const [sentiment, setSentiment] = useState('');
  const [importance, setImportance] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const dTicker = useDebounced(ticker);
  const dQ = useDebounced(q);
  const feed = useFeed<NewsDTO>('/api/news', { ticker: normalizeSymbol(dTicker) ?? '', q: dQ, sentiment, importance, limit: '20' }, 120_000);
  const job = feed.first?.job as { lastRunAt: string; lastStatus: string; lastError: string | null } | null | undefined;

  const refresh = async () => {
    setRefreshing(true);
    try {
      const r = await api<{ ran: boolean; message?: string; result?: { added: number } }>('/api/news/refresh', { method: 'POST' });
      toast(r.ran ? `נוספו ${r.result?.added ?? 0} כתבות` : (r.message ?? 'עודכן'), 'success');
      await feed.mutate();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="📰 חדשות"
        subtitle={job ? `עודכן ${timeAgo(job.lastRunAt)}` : undefined}
        action={
          <button className="btn-ghost" onClick={refresh} disabled={refreshing}>
            {refreshing ? <Spinner className="h-4 w-4" /> : <Icon name="refresh" className="h-4 w-4" />} רענן
          </button>
        }
      />
      <Card>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className="input" placeholder="חיפוש…" value={q} onChange={(e) => setQ(e.target.value)} dir="auto" />
          <input className="input" placeholder="טיקר (NVDA)" value={ticker} onChange={(e) => setTicker(e.target.value)} dir="ltr" autoCapitalize="characters" />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Segmented value={sentiment} onChange={setSentiment} options={[{ value: '', label: 'הכל' }, { value: 'positive', label: 'חיובי' }, { value: 'negative', label: 'שלילי' }, { value: 'neutral', label: 'ניטרלי' }]} />
          <Segmented value={importance} onChange={setImportance} options={[{ value: '', label: 'כל החדשות' }, { value: 'high', label: 'חשוב' }, { value: 'medium', label: 'בינוני' }]} />
        </div>
      </Card>
      <Card>
        {feed.error ? (
          <ErrorState error={feed.error} onRetry={() => feed.mutate()} />
        ) : feed.isLoading ? (
          <LoadingBlock rows={6} />
        ) : !feed.items.length ? (
          <EmptyState title="אין כתבות" hint="נסה סינון אחר." />
        ) : (
          <>
            {feed.items.map((n) => (
              <NewsItem key={n.id} n={n} />
            ))}
            {feed.hasMore && (
              <button className="btn-ghost mt-3 w-full" onClick={feed.loadMore} disabled={feed.loadingMore}>
                {feed.loadingMore ? <Spinner className="h-4 w-4" /> : 'טען עוד'}
              </button>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
