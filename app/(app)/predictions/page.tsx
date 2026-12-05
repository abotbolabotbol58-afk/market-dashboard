'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Card, Change, EmptyState, ErrorState, LoadingBlock, PageHeader, Spinner, Stat } from '@/components/ui';
import { api, errMsg, fmtDateTime, REGIME_LABEL, SIGNAL_LABEL, toast } from '@/lib/client';
import { useFeed } from '@/lib/useFeed';

interface Bucket {
  key: string;
  count: number;
  correct: number;
  accuracy: number | null;
  brier: number | null;
}
interface Stats {
  overall: Omit<Bucket, 'key'>;
  byConfidence: Bucket[];
  byRegime: Bucket[];
  bySignal: Bucket[];
  overTime: Bucket[];
  calibration: { range: string; count: number; avgPredicted: number | null; hitRate: number | null }[];
}
interface PredRow {
  id: string;
  symbol: string;
  createdAt: string;
  tradingDay: string;
  probUp: number;
  confidence: number;
  signal: string;
  regime: string;
  priceAtPrediction: number;
  outcome: { correct: boolean; changePct: number; targetDay: string; priceAtTarget: number } | null;
}

const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);

function BucketBars({ rows, label = (k: string) => k }: { rows: Bucket[]; label?: (k: string) => string }) {
  if (!rows.length) return <div className="py-4 text-center text-xs text-muted">אין עדיין נתונים</div>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1 flex justify-between text-xs">
            <span>{label(r.key)}</span>
            <span className="num text-muted">
              {pct(r.accuracy)} · {r.count} תחזיות
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface2" dir="rtl">
            <div className={`h-full ${r.accuracy != null && r.accuracy >= 0.5 ? 'bg-up' : 'bg-down'}`} style={{ width: `${(r.accuracy ?? 0) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function PredictionsPage() {
  const feed = useFeed<PredRow>('/api/predictions', { limit: '30' }, 300_000);
  const [busy, setBusy] = useState(false);
  const stats = feed.first?.stats as Stats | undefined;
  const pending = feed.first?.pending as number | undefined;

  const run = async () => {
    setBusy(true);
    try {
      const r = await api<{ predictions: { ran: boolean; result?: { created: number } }; outcomes: { ran: boolean; result?: { resolved: number } } }>('/api/predictions/run', { method: 'POST' });
      toast(`נוצרו ${r.predictions.result?.created ?? 0} תחזיות · נבדקו ${r.outcomes.result?.resolved ?? 0} תוצאות`, 'success');
      await feed.mutate();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="🤖 תחזיות AI"
        subtitle="כיוון המניה בסגירה הבאה, ומה היה הדיוק בפועל"
        action={
          <button className="btn-primary" onClick={run} disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <Icon name="refresh" className="h-4 w-4" />} הרץ עכשיו
          </button>
        }
      />
      {feed.error ? (
        <ErrorState error={feed.error} onRetry={() => feed.mutate()} />
      ) : !stats ? (
        <LoadingBlock rows={6} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="דיוק כולל" value={pct(stats.overall.accuracy)} sub={`${stats.overall.correct}/${stats.overall.count} נכונות`} />
            <Stat label="Brier Score" value={stats.overall.brier != null ? stats.overall.brier.toFixed(3) : '—'} sub="נמוך = טוב יותר" />
            <Stat label="ממתינות" value={pending ?? 0} />
            <Stat label="נבדקו" value={stats.overall.count} />
          </div>
          {stats.overall.count === 0 && (
            <div className="rounded-xl border border-warn/30 bg-warn/5 p-3 text-xs text-muted">התוצאות הראשונות יופיעו אחרי סגירת המסחר הקרובה.</div>
          )}
          <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card title="דיוק לפי ביטחון">
              <BucketBars rows={stats.byConfidence} />
            </Card>
            <Card title="דיוק לפי מצב שוק">
              <BucketBars rows={stats.byRegime} label={(k) => REGIME_LABEL[k] ?? k} />
            </Card>
            <Card title="דיוק לפי סיגנל">
              <BucketBars rows={stats.bySignal} label={(k) => SIGNAL_LABEL[k] ?? k} />
            </Card>
            <Card title="דיוק לפי שבוע">
              <BucketBars rows={stats.overTime.slice(-8)} label={(k) => `שבוע ${k}`} />
            </Card>
          </div>
          <Card title="כיול: האם 60% מתממש ב-60% מהמקרים?">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="py-2 text-start font-medium">טווח הסתברות</th>
                    <th className="text-start font-medium">כמות</th>
                    <th className="text-start font-medium">ממוצע חזוי</th>
                    <th className="text-start font-medium">שיעור הצלחה בפועל</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.calibration.map((c) => (
                    <tr key={c.range} className="border-t border-border">
                      <td className="num py-2">{c.range}</td>
                      <td className="num">{c.count}</td>
                      <td className="num">{pct(c.avgPredicted)}</td>
                      <td className={`num ${c.hitRate != null && c.avgPredicted != null ? (Math.abs(c.hitRate - c.avgPredicted) < 0.05 ? 'text-up' : 'text-warn') : ''}`}>{pct(c.hitRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="היסטוריית תחזיות">
            {!feed.items.length ? (
              <EmptyState title="אין תחזיות עדיין" hint='לחץ "הרץ עכשיו".' />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="text-xs text-muted">
                      <tr>
                        <th className="py-2 text-start font-medium">מניה</th>
                        <th className="text-start font-medium">נוצרה</th>
                        <th className="text-start font-medium">↑</th>
                        <th className="text-start font-medium">ביטחון</th>
                        <th className="text-start font-medium">סיגנל</th>
                        <th className="text-start font-medium">מצב שוק</th>
                        <th className="text-start font-medium">תוצאה</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feed.items.map((r) => (
                        <tr key={r.id} className="border-t border-border">
                          <td className="py-2">
                            <Link href={`/stocks/${encodeURIComponent(r.symbol)}`} className="num font-semibold text-accent">
                              {r.symbol}
                            </Link>
                          </td>
                          <td className="text-xs">{fmtDateTime(r.createdAt)}</td>
                          <td className="num">{Math.round(r.probUp * 100)}%</td>
                          <td className="num">{Math.round(r.confidence * 100)}%</td>
                          <td>{SIGNAL_LABEL[r.signal]}</td>
                          <td className="text-xs">{REGIME_LABEL[r.regime] ?? r.regime}</td>
                          <td>
                            {r.outcome ? (
                              <span className={r.outcome.correct ? 'text-up' : 'text-down'}>
                                {r.outcome.correct ? '✓' : '✗'} <Change value={r.outcome.changePct} className="text-xs" />
                              </span>
                            ) : (
                              <span className="text-xs text-muted">ממתין</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {feed.hasMore && (
                  <button className="btn-ghost mt-3 w-full" onClick={feed.loadMore} disabled={feed.loadingMore}>
                    {feed.loadingMore ? <Spinner className="h-4 w-4" /> : 'טען עוד'}
                  </button>
                )}
              </>
            )}
          </Card>
          <p className="text-[11px] text-muted">כלי סטטיסטי בלבד. לא ייעוץ השקעות.</p>
        </>
      )}
    </div>
  );
}
