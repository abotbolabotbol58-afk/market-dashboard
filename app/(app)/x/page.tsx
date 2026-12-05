'use client';
import { useState } from 'react';
import useSWR from 'swr';
import { PostItem, SourceBadge, type PostDTO } from '@/components/feeds';
import { Icon } from '@/components/Icon';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Segmented, Spinner } from '@/components/ui';
import { api, errMsg, timeAgo, toast } from '@/lib/client';
import { useMe } from '@/lib/hooks';
import { normalizeSymbol } from '@/lib/symbols';
import { useDebounced, useFeed } from '@/lib/useFeed';

interface Account {
  id: string;
  username: string;
  displayName: string | null;
  enabled: boolean;
  blueskyHandle: string | null;
  telegramChannel: string | null;
  _count: { posts: number };
}

export default function XPage() {
  const [account, setAccount] = useState('');
  const [ticker, setTicker] = useState('');
  const [sentiment, setSentiment] = useState('');
  const [newAcc, setNewAcc] = useState('');
  const [busy, setBusy] = useState(false);
  const dTicker = useDebounced(ticker);
  const feed = useFeed<PostDTO>('/api/x/posts', { account, ticker: normalizeSymbol(dTicker) ?? '', sentiment, limit: '20' }, 120_000);
  const accounts = useSWR<{ accounts: Account[] }>('/api/x/accounts');
  const isAdmin = useMe().canManage;
  type Job = { lastRunAt: string; lastStatus: string; lastError: string | null } | null;
  const first = feed.first as { enabled?: boolean; refreshMinutes?: number; job?: Job; mirrorsJob?: Job; mirrorAccounts?: number } | undefined;
  const lastJob = [first?.job, first?.mirrorsJob].filter(Boolean).sort((a, b) => (b as NonNullable<Job>).lastRunAt.localeCompare((a as NonNullable<Job>).lastRunAt))[0];

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, 'success');
      await Promise.all([accounts.mutate(), feed.mutate()]);
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="𝕏 פוסטים"
        subtitle={lastJob ? `עודכן ${timeAgo(lastJob.lastRunAt)}` : undefined}
        action={
          <button
            className="btn-ghost"
            disabled={busy}
            onClick={() => act(async () => {
              const r = await api<{ ran: boolean; added: number; message?: string }>('/api/x/refresh', { method: 'POST' });
              if (!r.ran && r.message) toast(r.message);
            }, 'הפיד עודכן')}
          >
            {busy ? <Spinner className="h-4 w-4" /> : <Icon name="refresh" className="h-4 w-4" />} רענן
          </button>
        }
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card>
            <div className="grid gap-2 sm:grid-cols-2">
              <select className="input" value={account} onChange={(e) => setAccount(e.target.value)} aria-label="סנן לפי חשבון">
                <option value="">כל החשבונות</option>
                {accounts.data?.accounts.map((a) => (
                  <option key={a.id} value={a.username}>
                    @{a.username}
                  </option>
                ))}
              </select>
              <input className="input" placeholder="טיקר (TSLA)" value={ticker} onChange={(e) => setTicker(e.target.value)} dir="ltr" autoCapitalize="characters" />
            </div>
            <div className="mt-2">
              <Segmented value={sentiment} onChange={setSentiment} options={[{ value: '', label: 'הכל' }, { value: 'positive', label: 'חיובי' }, { value: 'negative', label: 'שלילי' }, { value: 'neutral', label: 'ניטרלי' }]} />
            </div>
          </Card>
          <Card>
            {feed.error ? (
              <ErrorState error={feed.error} onRetry={() => feed.mutate()} />
            ) : feed.isLoading ? (
              <LoadingBlock rows={6} />
            ) : !feed.items.length ? (
              <EmptyState title="אין פוסטים" hint={account || ticker || sentiment ? 'נסה סינון אחר.' : 'לחץ רענן.'} />
            ) : (
              <>
                {feed.items.map((p) => (
                  <PostItem key={p.id} p={p} />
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

        <Card title={`חשבונות במעקב (${accounts.data?.accounts.length ?? 0})`}>
          {isAdmin && (
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (newAcc.trim()) act(() => api('/api/x/accounts', { method: 'POST', body: { username: newAcc } }).then(() => setNewAcc('')), 'החשבון נוסף');
              }}
            >
              <input className="input" placeholder="@username" value={newAcc} onChange={(e) => setNewAcc(e.target.value)} dir="ltr" autoCapitalize="none" />
              <button className="btn-primary shrink-0" disabled={busy}>
                <Icon name="plus" className="h-4 w-4" />
              </button>
            </form>
          )}
          {!accounts.data ? (
            <LoadingBlock rows={5} />
          ) : (
            <ul className="divide-y divide-border">
              {accounts.data.accounts.map((a) => (
                <li key={a.id} className="flex min-h-[48px] items-center justify-between gap-2">
                  <a href={`https://x.com/${a.username}`} target="_blank" rel="noopener noreferrer" className="min-w-0">
                    <div className={`num truncate text-sm font-medium ${a.enabled ? '' : 'text-muted line-through'}`}>@{a.username}</div>
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted">
                      {a.blueskyHandle && <SourceBadge source="bluesky" />}
                      {a.telegramChannel && <SourceBadge source="telegram" />}
                      <span className="truncate">
                        {a._count.posts ? `${a._count.posts} פוסטים` : a.blueskyHandle || a.telegramChannel ? '' : 'קישור בלבד'}
                      </span>
                    </div>
                  </a>
                  {isAdmin && (
                    <div className="flex shrink-0">
                      <button className="btn-icon h-9 w-9" onClick={() => act(() => api(`/api/x/accounts/${a.id}`, { method: 'PATCH', body: { enabled: !a.enabled } }), a.enabled ? 'הושבת' : 'הופעל')} aria-label={a.enabled ? 'השבת' : 'הפעל'}>
                        <Icon name={a.enabled ? 'check' : 'close'} className="h-4 w-4" />
                      </button>
                      <button className="btn-icon h-9 w-9 hover:text-down" onClick={() => window.confirm(`להסיר את @${a.username}?`) && act(() => api(`/api/x/accounts/${a.id}`, { method: 'DELETE' }), 'הוסר')} aria-label="הסר">
                        <Icon name="trash" className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
