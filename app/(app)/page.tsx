'use client';
import Link from 'next/link';
import useSWR from 'swr';
import { NewsItem, PostItem, RegimeCard, YouTubeCard, type NewsDTO, type PostDTO, type YouTubeDTO } from '@/components/feeds';
import { useLiveQuotes } from '@/components/LiveQuotes';
import { QuoteRow } from '@/components/QuoteRow';
import { Card, Change, EmptyState, ErrorState, LoadingBlock } from '@/components/ui';
import { fmtPct, fmtPrice, timeAgo } from '@/lib/client';
import { useLatestPredictions, useRegime, useWatchlists } from '@/lib/hooks';
import { INDEX_NAMES, INDEX_SYMBOLS } from '@/lib/symbols';

const more = (href: string) => (
  <Link href={href} className="text-xs text-accent">
    הכל
  </Link>
);

export default function DashboardPage() {
  const regime = useRegime();
  const wl = useWatchlists();
  const list = wl.data?.watchlists.find((w) => w.id === wl.data?.defaultWatchlistId) ?? wl.data?.watchlists[0];
  const symbols = list?.items.map((i) => i.symbol) ?? [];
  const quotes = useLiveQuotes(symbols);
  const preds = useLatestPredictions(symbols);
  const news = useSWR<{ items: NewsDTO[] }>('/api/news?limit=6&importance=high', { refreshInterval: 120_000 });
  const posts = useSWR<{ items: PostDTO[]; enabled: boolean }>('/api/x/posts?limit=5', { refreshInterval: 120_000 });
  const yt = useSWR<{ sources: YouTubeDTO[] }>('/api/youtube');
  const events = useSWR<{ items: { id: string; message: string; triggeredAt: string; read: boolean }[] }>('/api/alerts/events?limit=5', { refreshInterval: 60_000 });

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-3">
      <div className="min-w-0 space-y-4 lg:col-span-2">
        <Card title="מצב השוק" action={more('/markets')}>
          {regime.error ? <ErrorState error={regime.error} onRetry={() => regime.mutate()} /> : regime.data ? <RegimeCard r={regime.data.regime} /> : <LoadingBlock rows={2} />}
        </Card>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          {INDEX_SYMBOLS.map((s) => {
            const q = quotes[s];
            // Tint by direction (a rising VIX is bad news, so it is inverted).
            const good = q && Math.abs(q.changePct) >= 0.01 ? (s === 'VIX' ? q.changePct < 0 : q.changePct > 0) : null;
            const tint = good == null ? '' : good ? 'border-up/40 bg-up/10' : 'border-down/40 bg-down/10';
            return (
              <Link key={s} href={`/stocks/${s}`} className={`card min-w-0 p-3 transition last:col-span-2 hover:border-accent/50 sm:last:col-span-1 ${tint}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="num text-sm font-bold">{s}</span>
                  {/* rising VIX is bearish, so its colors are inverted */}
                  {s === 'VIX' && q ? (
                    <span className={`num text-xs font-medium ${q.changePct > 0 ? 'text-down' : 'text-up'}`}>{fmtPct(q.changePct)}</span>
                  ) : (
                    <Change value={q?.changePct} className="text-xs" />
                  )}
                </div>
                <div className="num mt-1 text-lg font-semibold">{fmtPrice(q?.price)}</div>
                <div className="truncate text-[11px] text-muted">{INDEX_NAMES[s]}</div>
              </Link>
            );
          })}
        </div>

        <Card title={list ? `⭐ ${list.name}` : 'רשימת מעקב'} action={more('/watchlists')}>
          {wl.error ? (
            <ErrorState error={wl.error} onRetry={() => wl.mutate()} />
          ) : !wl.data ? (
            <LoadingBlock />
          ) : !symbols.length ? (
            <EmptyState title="הרשימה ריקה" action={<Link href="/watchlists?add=1" className="btn-primary">הוסף מניה</Link>} />
          ) : (
            <div className="-mx-2 divide-y divide-border">
              {symbols.map((s) => (
                <QuoteRow key={s} symbol={s} quote={quotes[s]} prediction={preds.data?.predictions[s]} />
              ))}
            </div>
          )}
        </Card>

        <Card title="📰 חדשות חשובות" action={more('/news')}>
          {news.error ? <ErrorState error={news.error} onRetry={() => news.mutate()} /> : !news.data ? <LoadingBlock rows={3} /> : news.data.items.length ? news.data.items.map((n) => <NewsItem key={n.id} n={n} />) : <EmptyState title="אין חדשות חשובות כרגע" />}
        </Card>
      </div>

      <div className="min-w-0 space-y-4">
        <Card title="🔔 התראות אחרונות" action={more('/alerts')}>
          {!events.data ? (
            <LoadingBlock rows={2} />
          ) : events.data.items.length ? (
            <ul className="space-y-2">
              {events.data.items.map((e) => (
                <li key={e.id} className={`rounded-xl p-2 text-sm ${e.read ? 'bg-surface2' : 'bg-warn/10'}`}>
                  <div dir="auto">{e.message}</div>
                  <div className="text-[11px] text-muted">{timeAgo(e.triggeredAt)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="אין התראות" action={<Link href="/alerts" className="btn-ghost">צור התראה</Link>} />
          )}
        </Card>

        <Card title="▶️ YouTube" action={more('/youtube')}>
          {!yt.data ? <LoadingBlock rows={2} /> : yt.data.sources[0] ? <YouTubeCard s={yt.data.sources[0]} /> : <EmptyState title="אין סרטונים" />}
        </Card>

        <Card title="𝕏 פוסטים אחרונים" action={more('/x')}>
          {!posts.data ? (
            <LoadingBlock rows={3} />
          ) : posts.data.items.length ? (
            posts.data.items.map((p) => <PostItem key={p.id} p={p} />)
          ) : (
            <EmptyState title="אין פוסטים עדיין" />
          )}
        </Card>
      </div>
    </div>
  );
}
