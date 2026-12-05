'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import useSWR from 'swr';
import { Icon } from '@/components/Icon';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Spinner } from '@/components/ui';
import { api, errMsg, fmtDateTime, timeAgo, toast } from '@/lib/client';
import { normalizeSymbol } from '@/lib/symbols';
import { ALERT_LABELS, ALERT_TYPES, type AlertType } from '@/lib/types';
import { useFeed } from '@/lib/useFeed';

interface AlertDTO {
  id: string;
  symbol: string;
  type: AlertType;
  threshold: number;
  enabled: boolean;
  note: string | null;
  lastTriggeredAt: string | null;
}
interface EventDTO {
  id: string;
  symbol: string;
  message: string;
  triggeredAt: string;
  read: boolean;
}

const DEFAULTS: Partial<Record<AlertType, number>> = { change_up: 3, change_down: 3, rvol_above: 2, rsi_above: 70, rsi_below: 30, sentiment_above: 0.5, sentiment_below: -0.5, news_high: 1, prob_up_above: 65, prob_down_above: 65 };

function AlertsInner() {
  const params = useSearchParams();
  const alerts = useSWR<{ alerts: AlertDTO[] }>('/api/alerts');
  const events = useFeed<EventDTO>('/api/alerts/events', { limit: '30' }, 60_000);
  const [symbol, setSymbol] = useState(params.get('symbol') ?? '');
  const [type, setType] = useState<AlertType>('price_above');
  const [threshold, setThreshold] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (DEFAULTS[type] != null) setThreshold(String(DEFAULTS[type]));
    else setThreshold('');
  }, [type]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = normalizeSymbol(symbol);
    const th = Number(threshold);
    if (!s) return toast('סימול לא תקין', 'error');
    if (!Number.isFinite(th)) return toast('ערך סף לא תקין', 'error');
    setBusy(true);
    try {
      await api('/api/alerts', { method: 'POST', body: { symbol: s, type, threshold: th, note: note || undefined } });
      toast('ההתראה נשמרה', 'success');
      setNote('');
      await alerts.mutate();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const patch = async (id: string, body: object) => {
    try {
      await api(`/api/alerts/${id}`, { method: 'PATCH', body });
      await alerts.mutate();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const del = async (id: string) => {
    try {
      await api(`/api/alerts/${id}`, { method: 'DELETE' });
      await alerts.mutate();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const markAll = async () => {
    await api('/api/alerts/events', { method: 'PATCH', body: { all: true } }).catch(() => undefined);
    await events.mutate();
    window.dispatchEvent(new CustomEvent('md-alert-event'));
  };

  const needsValue = type !== 'news_high';

  return (
    <div className="space-y-4">
      <PageHeader title="🔔 התראות" />
      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <Card title="התראה חדשה">
          <form onSubmit={create} className="space-y-3">
            <label className="block space-y-1">
              <span className="label">סימול</span>
              <input className="input" value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="NVDA" dir="ltr" autoCapitalize="characters" required />
            </label>
            <label className="block space-y-1">
              <span className="label">סוג</span>
              <select className="input" value={type} onChange={(e) => setType(e.target.value as AlertType)}>
                {ALERT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ALERT_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            {needsValue && (
              <label className="block space-y-1">
                <span className="label">ערך סף</span>
                <input className="input" value={threshold} onChange={(e) => setThreshold(e.target.value)} inputMode="decimal" dir="ltr" required />
              </label>
            )}
            <label className="block space-y-1">
              <span className="label">הערה (לא חובה)</span>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
            </label>
            <button className="btn-primary w-full" disabled={busy}>
              {busy ? <Spinner className="h-4 w-4" /> : <Icon name="plus" className="h-4 w-4" />} שמור התראה
            </button>
            <p className="text-[11px] text-muted">
              להתראות לטלפון, הפעל אותן ב
              <Link href="/settings" className="text-accent">
                הגדרות
              </Link>
              .
            </p>
          </form>
        </Card>

        <Card title={`ההתראות שלי (${alerts.data?.alerts.length ?? 0})`} className="lg:col-span-2">
          {alerts.error ? (
            <ErrorState error={alerts.error} onRetry={() => alerts.mutate()} />
          ) : !alerts.data ? (
            <LoadingBlock rows={3} />
          ) : !alerts.data.alerts.length ? (
            <EmptyState title="אין התראות" />
          ) : (
            <ul className="divide-y divide-border">
              {alerts.data.alerts.map((a) => (
                <li key={a.id} className="flex min-h-[56px] items-center gap-3 py-2">
                  <button
                    role="switch"
                    aria-checked={a.enabled}
                    aria-label={a.enabled ? 'השבת התראה' : 'הפעל התראה'}
                    onClick={() => patch(a.id, { enabled: !a.enabled })}
                    className={`relative h-7 w-12 shrink-0 rounded-full transition ${a.enabled ? 'bg-up' : 'bg-border'}`}
                  >
                    <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${a.enabled ? 'right-1' : 'right-6'}`} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm">
                      <Link href={`/stocks/${encodeURIComponent(a.symbol)}`} className="num font-bold text-accent">
                        {a.symbol}
                      </Link>{' '}
                      {ALERT_LABELS[a.type]} {a.type !== 'news_high' && <span className="num font-semibold">{a.threshold}</span>}
                    </div>
                    <div className="truncate text-[11px] text-muted">
                      {a.note ? `${a.note} · ` : ''}
                      {a.lastTriggeredAt ? `הופעלה ${timeAgo(a.lastTriggeredAt)}` : 'טרם הופעלה'}
                    </div>
                  </div>
                  <button className="btn-icon hover:text-down" onClick={() => del(a.id)} aria-label="מחק">
                    <Icon name="trash" className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div id="events">
        <Card title="היסטוריה" action={<button className="text-xs text-accent" onClick={markAll}>סמן הכל כנקרא</button>}>
          {events.isLoading ? (
            <LoadingBlock rows={3} />
          ) : !events.items.length ? (
            <EmptyState title="עדיין לא הופעלו התראות" />
          ) : (
            <>
              <ul className="space-y-2">
                {events.items.map((e) => (
                  <li key={e.id} className={`rounded-xl p-3 ${e.read ? 'bg-surface2' : 'border border-warn/30 bg-warn/10'}`}>
                    <div className="text-sm" dir="auto">
                      {e.message}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted">{fmtDateTime(e.triggeredAt)}</div>
                  </li>
                ))}
              </ul>
              {events.hasMore && (
                <button className="btn-ghost mt-3 w-full" onClick={events.loadMore} disabled={events.loadingMore}>
                  טען עוד
                </button>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function AlertsPage() {
  return (
    <Suspense fallback={<LoadingBlock rows={6} />}>
      <AlertsInner />
    </Suspense>
  );
}
