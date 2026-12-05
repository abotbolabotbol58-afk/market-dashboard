'use client';
import { useState } from 'react';
import useSWR from 'swr';
import { YouTubeCard, type YouTubeDTO } from '@/components/feeds';
import { Icon } from '@/components/Icon';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Spinner } from '@/components/ui';
import { api, errMsg, fmtDateTime, toast } from '@/lib/client';
import { useMe } from '@/lib/hooks';

export default function YouTubePage() {
  const { data, error, mutate } = useSWR<{ sources: YouTubeDTO[] }>('/api/youtube', { refreshInterval: 300_000 });
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const { canManage } = useMe();

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok, 'success');
      await mutate();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="▶️ YouTube"
        action={
          <button className="btn-ghost" disabled={busy} onClick={() => act(() => api('/api/youtube?refresh=1'), 'עודכן')}>
            {busy ? <Spinner className="h-4 w-4" /> : <Icon name="refresh" className="h-4 w-4" />} רענן
          </button>
        }
      />
      {canManage && (
      <Card>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) act(() => api('/api/youtube', { method: 'POST', body: { url } }).then(() => setUrl('')), 'הסרטון נוסף');
          }}
        >
          <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="הדבק קישור YouTube" dir="ltr" inputMode="url" />
          <button className="btn-primary shrink-0" disabled={busy}>
            <Icon name="plus" className="h-4 w-4" /> הוסף
          </button>
        </form>
      </Card>
      )}
      {error ? (
        <ErrorState error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <LoadingBlock rows={4} />
      ) : !data.sources.length ? (
        <EmptyState title="אין סרטונים" />
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          {data.sources.map((s) => {
            let latest: { videoId: string; title: string; publishedAt: string }[] = [];
            try {
              latest = JSON.parse(s.latestVideos);
            } catch {
              latest = [];
            }
            return (
              <Card
                key={s.id}
                action={
                  canManage && (
                    <button className="btn-icon hover:text-down" onClick={() => window.confirm('להסיר את הסרטון?') && act(() => api(`/api/youtube/${s.id}`, { method: 'DELETE' }), 'הוסר')} aria-label="הסר">
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  )
                }
              >
                <YouTubeCard s={s} />
                {latest.length > 0 && (
                  <div className="mt-3 border-t border-border pt-3">
                    <div className="label mb-2">עוד מהערוץ</div>
                    <ul className="space-y-1.5">
                      {latest.slice(0, 5).map((v) => (
                        <li key={v.videoId}>
                          <a href={`https://www.youtube.com/watch?v=${v.videoId}`} target="_blank" rel="noopener noreferrer" className="flex justify-between gap-2 text-xs hover:text-accent">
                            <span className="truncate" dir="auto">{v.title}</span>
                            <span className="shrink-0 text-muted">{fmtDateTime(v.publishedAt)}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
