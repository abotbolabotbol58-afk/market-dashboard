'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import useSWR from 'swr';
import { NewsItem, PostItem, type NewsDTO, type PostDTO } from '@/components/feeds';
import { Icon } from '@/components/Icon';
import { useLiveQuotes } from '@/components/LiveQuotes';
import { StockChart } from '@/components/StockChart';
import { Card, Change, EmptyState, ErrorState, LoadingBlock, ProbabilityBar, Stat } from '@/components/ui';
import { api, errMsg, fmtCompact, fmtDateTime, fmtNum, fmtPct, fmtPrice, SIGNAL_LABEL, timeAgo, toast, tone, TREND_LABEL } from '@/lib/client';
import { useWatchlists } from '@/lib/hooks';
import { normalizeSymbol } from '@/lib/symbols';
import type { PredictionResult, Quote, Technicals, Timeframe } from '@/lib/types';

interface StockDTO {
  quote: Quote;
  technicals: Technicals;
  prediction: PredictionResult | null;
  sentiment: { score: number; count: number; xCount: number; newsCount: number };
  profile: { marketCap: number | null; name: string | null; industry: string | null; logo: string | null } | null;
  news: NewsDTO[];
  posts: PostDTO[];
  history: { id: string; createdAt: string; probUp: number; confidence: number; signal: string; priceAtPrediction: number; outcome: { correct: boolean; changePct: number; targetDay: string } | null }[];
}

const STATE_LABEL: Record<string, string> = { pre: 'Pre-Market', regular: 'מסחר פתוח', post: 'After-Hours', closed: 'השוק סגור' };

export default function StockPage() {
  const params = useParams<{ symbol: string }>();
  const symbol = normalizeSymbol(decodeURIComponent(params.symbol ?? '')) ?? '';
  const { data, error, mutate } = useSWR<StockDTO>(symbol ? `/api/stock/${encodeURIComponent(symbol)}` : null, { refreshInterval: 60_000 });
  const settings = useSWR<{ user: { defaultTimeframe: Timeframe } }>('/api/settings');
  const live = useLiveQuotes(symbol ? [symbol] : []);
  const wl = useWatchlists();
  const [busy, setBusy] = useState(false);

  if (!symbol) return <ErrorState error={new Error('סימול לא תקין')} />;
  const q = live[symbol] ?? data?.quote;
  const t = data?.technicals;
  const p = data?.prediction;
  const defaultList = wl.data?.watchlists.find((w) => w.id === wl.data?.defaultWatchlistId) ?? wl.data?.watchlists[0];
  const inList = !!defaultList?.items.some((i) => i.symbol === symbol);

  const toggleWatch = async () => {
    if (!defaultList) return;
    setBusy(true);
    try {
      if (inList) await api(`/api/watchlists/${defaultList.id}/items/${encodeURIComponent(symbol)}`, { method: 'DELETE' });
      else await api(`/api/watchlists/${defaultList.id}/items`, { method: 'POST', body: { symbol } });
      await wl.mutate();
      toast(inList ? `${symbol} הוסרה מ"${defaultList.name}"` : `${symbol} נוספה ל"${defaultList.name}"`, 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      {/* Header */}
      <div className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {data?.profile?.logo && <img src={data.profile.logo} alt="" className="h-7 w-7 rounded-md bg-white object-contain" />}
              <h1 className="num text-2xl font-bold">{symbol}</h1>
              {q && <span className="rounded-full bg-surface2 px-2 py-0.5 text-[11px] text-muted">{STATE_LABEL[q.marketState]}</span>}
              {q?.delayed && <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] text-warn">נתונים מושהים</span>}
            </div>
            <div className="mt-0.5 truncate text-sm text-muted">
              {q?.name ?? data?.profile?.name ?? '…'} {q?.exchange && `· ${q.exchange}`} {data?.profile?.industry && `· ${data.profile.industry}`}
            </div>
          </div>
          <div className="flex gap-2">
            <button className={inList ? 'btn-ghost' : 'btn-primary'} onClick={toggleWatch} disabled={busy || !defaultList}>
              <Icon name={inList ? 'check' : 'plus'} className="h-4 w-4" />
              {inList ? 'ברשימה' : 'הוסף לרשימה'}
            </button>
            <Link href={`/alerts?symbol=${encodeURIComponent(symbol)}`} className="btn-ghost" aria-label="צור התראה">
              <Icon name="bell" className="h-4 w-4" />
            </Link>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-1">
          <span className="num text-3xl font-bold">{fmtPrice(q?.price)}</span>
          <span className={`num text-lg font-semibold ${tone(q?.change)}`}>
            {q ? `${q.change > 0 ? '+' : ''}${fmtPrice(q.change)}` : ''} ({fmtPct(q?.changePct)})
          </span>
          {q?.extPrice != null && q.extSession && (
            <span className="text-sm text-muted">
              {q.extSession === 'pre' ? 'Pre-Market' : 'After-Hours'}: <span className="num font-semibold text-fg">{fmtPrice(q.extPrice)}</span>{' '}
              <span className={`num ${tone(q.extChangePct)}`}>{fmtPct(q.extChangePct)}</span>
            </span>
          )}
        </div>
        {q && <div className="mt-1 text-[11px] text-muted">עסקה אחרונה {timeAgo(q.lastTradeTime * 1000)} · עודכן {timeAgo(q.fetchedAt)}</div>}
      </div>

      {error && !data && <ErrorState error={error} onRetry={() => mutate()} />}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        <Stat label="Volume" value={fmtCompact(q?.volume)} sub={`ממוצע ${fmtCompact(q?.avgVolume20)}`} />
        <Stat label="Relative Volume" value={q?.relativeVolume != null ? `${q.relativeVolume.toFixed(2)}x` : '—'} sub="מותאם לשעה" />
        <Stat label="Market Cap" value={fmtCompact(q?.marketCap ?? data?.profile?.marketCap)} />
        <Stat label="טווח יומי" value={`${fmtPrice(q?.dayLow)} – ${fmtPrice(q?.dayHigh)}`} />
        <Stat label="טווח שנתי" value={`${fmtPrice(q?.yearLow)} – ${fmtPrice(q?.yearHigh)}`} />
        <Stat label="סגירה קודמת" value={fmtPrice(q?.previousClose)} />
        <Stat label="ATR (14)" value={fmtNum(t?.atr14)} sub={t?.atrPct != null ? `${t.atrPct.toFixed(2)}% מהמחיר` : undefined} />
        <Stat label="תנודתיות 20D" value={t?.volatility20 != null ? `${t.volatility20.toFixed(1)}%` : '—'} sub="שנתית" />
      </div>

      {/* Chart */}
      <Card>
        {settings.data || settings.error ? (
          <StockChart key={symbol} symbol={symbol} quote={q} defaultTf={settings.data?.user.defaultTimeframe ?? '1D'} />
        ) : (
          <LoadingBlock rows={3} />
        )}
      </Card>

      {!data ? (
        !error && <LoadingBlock rows={4} />
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <Card title="🤖 תחזית AI לסגירה הבאה">
            {p ? (
              <div className="space-y-3">
                <ProbabilityBar probUp={p.probUp} confidence={p.confidence} />
                <div className="flex flex-wrap gap-2 text-sm">
                  <span className={`rounded-full px-3 py-1 font-semibold ${p.signal === 'bullish' ? 'bg-up/15 text-up' : p.signal === 'bearish' ? 'bg-down/15 text-down' : 'bg-surface2 text-muted'}`}>
                    Signal: {SIGNAL_LABEL[p.signal]}
                  </span>
                  <span className="rounded-full bg-surface2 px-3 py-1">Technical Score: <span className="num">{p.technicalScore}</span></span>
                  <span className="rounded-full bg-surface2 px-3 py-1">Sentiment: <span className="num">{p.sentimentScore.toFixed(2)}</span></span>
                </div>
                <ul className="space-y-1.5">
                  {p.factors.map((f) => (
                    <li key={f.key} className="flex items-center gap-2 text-xs">
                      <span className="w-32 shrink-0 truncate text-muted">{f.label}</span>
                      <div className="relative h-1.5 flex-1 rounded-full bg-surface2" dir="ltr">
                        <div className="absolute inset-y-0 left-1/2 w-px bg-border" />
                        <div
                          className={`absolute inset-y-0 rounded-full ${f.value >= 0 ? 'bg-up' : 'bg-down'}`}
                          style={f.value >= 0 ? { left: '50%', width: `${f.value * 50}%` } : { right: '50%', width: `${-f.value * 50}%` }}
                        />
                      </div>
                      <span className="num w-28 shrink-0 truncate text-end text-muted">{f.detail}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-muted">
                  לא ייעוץ השקעות ·{' '}
                  <Link href="/predictions" className="text-accent">
                    דיוק התחזיות
                  </Link>
                </p>
              </div>
            ) : (
              <EmptyState title="אין תחזית לסימול הזה" />
            )}
          </Card>

          <Card title="📐 ניתוח טכני">
            {t && (
              <>
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm">
                    מגמה: <b>{TREND_LABEL[t.trend]}</b>
                  </span>
                  <span className="num rounded-full bg-surface2 px-3 py-1 text-sm">Score {t.technicalScore}/100</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Stat label="RSI (14)" value={fmtNum(t.rsi14, 1)} sub={t.rsi14 == null ? undefined : t.rsi14 > 70 ? 'קניית יתר' : t.rsi14 < 30 ? 'מכירת יתר' : 'ניטרלי'} />
                  <Stat label="MACD" value={fmtNum(t.macd, 3)} sub={`Signal ${fmtNum(t.macdSignal, 3)}`} />
                  <Stat label="MACD Histogram" value={<span className={tone(t.macdHist)}>{fmtNum(t.macdHist, 3)}</span>} />
                  <Stat label="EMA 20" value={fmtPrice(t.ema20)} sub={t.ema20 ? (t.price > t.ema20 ? 'מעל' : 'מתחת') : undefined} />
                  <Stat label="SMA 50" value={fmtPrice(t.sma50)} sub={t.sma50 ? (t.price > t.sma50 ? 'מעל' : 'מתחת') : undefined} />
                  <Stat label="SMA 200" value={fmtPrice(t.sma200)} sub={t.sma200 ? (t.price > t.sma200 ? 'מעל' : 'מתחת') : undefined} />
                  <Stat label="VWAP (היום)" value={fmtPrice(t.vwap)} sub={t.vwap ? (t.price > t.vwap ? 'מעל' : 'מתחת') : undefined} />
                  <Stat label="Momentum (10D)" value={<span className={tone(t.momentum10)}>{fmtPct(t.momentum10)}</span>} />
                  <Stat label="Relative Volume" value={t.relativeVolume != null ? `${t.relativeVolume.toFixed(2)}x` : '—'} />
                </div>
              </>
            )}
          </Card>

          <Card title={`📰 חדשות על ${symbol}`}>
            {data.news.length ? data.news.map((n) => <NewsItem key={n.id} n={n} />) : <EmptyState title="אין חדשות מקושרות עדיין" />}
          </Card>

          <Card title={`𝕏 פוסטים על ${symbol}`} action={<span className="num text-xs text-muted">Sentiment 48h: {data.sentiment.score.toFixed(2)} ({data.sentiment.count})</span>}>
            {data.posts.length ? data.posts.map((x) => <PostItem key={x.id} p={x} />) : <EmptyState title="אין פוסטים מקושרים עדיין" />}
          </Card>

          {data.history.length > 0 && (
            <Card title="היסטוריית תחזיות" className="lg:col-span-2">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="text-xs text-muted">
                    <tr>
                      <th className="py-2 text-start font-medium">נוצרה</th>
                      <th className="text-start font-medium">↑ הסתברות</th>
                      <th className="text-start font-medium">ביטחון</th>
                      <th className="text-start font-medium">Signal</th>
                      <th className="text-start font-medium">תוצאה</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.map((h) => (
                      <tr key={h.id} className="border-t border-border">
                        <td className="py-2 text-xs">{fmtDateTime(h.createdAt)}</td>
                        <td className="num">{Math.round(h.probUp * 100)}%</td>
                        <td className="num">{Math.round(h.confidence * 100)}%</td>
                        <td>{SIGNAL_LABEL[h.signal]}</td>
                        <td>{h.outcome ? <span className={h.outcome.correct ? 'text-up' : 'text-down'}>{h.outcome.correct ? '✓' : '✗'} <Change value={h.outcome.changePct} className="text-xs" /></span> : <span className="text-muted">ממתין</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
