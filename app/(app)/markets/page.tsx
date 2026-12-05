'use client';
import Link from 'next/link';
import { RegimeCard } from '@/components/feeds';
import { useLiveQuotes } from '@/components/LiveQuotes';
import { Card, Change, ErrorState, LoadingBlock, PageHeader } from '@/components/ui';
import { fmtDateTime, fmtNum, fmtPct, fmtPrice, REGIME_LABEL, tone, TREND_LABEL } from '@/lib/client';
import { useRegime } from '@/lib/hooks';
import { INDEX_NAMES, INDEX_SYMBOLS } from '@/lib/symbols';

export default function MarketsPage() {
  const { data, error, mutate } = useRegime(true);
  const quotes = useLiveQuotes([...INDEX_SYMBOLS]);

  return (
    <div className="space-y-4">
      <PageHeader title="שווקים" />
      {error ? (
        <ErrorState error={error} onRetry={() => mutate()} />
      ) : !data ? (
        <LoadingBlock rows={6} />
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          <Card title="מצב השוק" className="lg:col-span-1">
            <RegimeCard r={data.regime} detailed />
          </Card>
          <Card title="מדדים" className="lg:col-span-2">
            <div className="space-y-2">
              {data.regime.indices.map((x) => {
                const q = quotes[x.symbol];
                const price = q?.price ?? x.price;
                return (
                  <Link key={x.symbol} href={`/stocks/${x.symbol}`} className="block rounded-xl bg-surface2 p-3 hover:ring-1 hover:ring-accent/40">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="num font-bold">{x.symbol}</span>
                        <span className="ms-2 text-xs text-muted">{INDEX_NAMES[x.symbol]}</span>
                      </div>
                      <div className="text-end">
                        <span className="num font-semibold">{fmtPrice(price)}</span>
                        <Change value={q?.changePct ?? x.changePct} className="ms-2 text-sm" />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-5">
                      <div>
                        <span className="text-muted">מגמה: </span>
                        {TREND_LABEL[x.trend]}
                      </div>
                      <div>
                        <span className="text-muted">RSI: </span>
                        <span className="num">{fmtNum(x.rsi14, 1)}</span>
                      </div>
                      <div>
                        <span className="text-muted">20D: </span>
                        <span className={`num ${tone(x.return20)}`}>{fmtPct(x.return20)}</span>
                      </div>
                      <div>
                        <span className="text-muted">מול SMA200: </span>
                        <span className={x.sma200 == null ? '' : price > x.sma200 ? 'text-up' : 'text-down'}>{x.sma200 == null ? '—' : price > x.sma200 ? 'מעל' : 'מתחת'}</span>
                      </div>
                      <div>
                        <span className="text-muted">מול SPY: </span>
                        <span className={`num ${tone(x.rsVsSpy20)}`}>{x.rsVsSpy20 == null ? '—' : fmtPct(x.rsVsSpy20)}</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
          <Card title="היסטוריית מצב שוק" className="lg:col-span-3">
            {data.history.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead className="text-xs text-muted">
                    <tr className="text-start">
                      <th className="py-2 text-start font-medium">זמן</th>
                      <th className="text-start font-medium">מצב</th>
                      <th className="text-start font-medium">ציון</th>
                      <th className="text-start font-medium">Breadth</th>
                      <th className="text-start font-medium">VIX</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.slice(0, 30).map((h) => (
                      <tr key={h.createdAt} className="border-t border-border">
                        <td className="py-2 text-xs">{fmtDateTime(h.createdAt)}</td>
                        <td>{REGIME_LABEL[h.regime]}</td>
                        <td className="num">{h.score}</td>
                        <td className="num">{h.breadth}</td>
                        <td className="num">{fmtNum(h.vix)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-6 text-center text-sm text-muted">עדיין אין היסטוריה.</div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
