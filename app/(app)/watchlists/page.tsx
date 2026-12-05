'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useLiveQuotes } from '@/components/LiveQuotes';
import { QuoteRow } from '@/components/QuoteRow';
import { SymbolSearch } from '@/components/SymbolSearch';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from '@/components/ui';
import { api, errMsg, toast } from '@/lib/client';
import { useLatestPredictions, useWatchlists, type WatchlistDTO } from '@/lib/hooks';

function WatchlistsInner() {
  const params = useSearchParams();
  const { data, error, mutate } = useWatchlists();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const lists = data?.watchlists ?? [];
  const active: WatchlistDTO | undefined = lists.find((w) => w.id === activeId) ?? lists.find((w) => w.id === data?.defaultWatchlistId) ?? lists[0];
  const symbols = active?.items.map((i) => i.symbol) ?? [];
  const quotes = useLiveQuotes(symbols);
  const preds = useLatestPredictions(symbols);

  useEffect(() => {
    if (!activeId && active) setActiveId(active.id);
  }, [active, activeId]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      await mutate();
      if (ok) toast(ok, 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const add = (symbol: string) => active && run(() => api(`/api/watchlists/${active.id}/items`, { method: 'POST', body: { symbol } }), `${symbol} נוספה`);
  const remove = (symbol: string) => active && run(() => api(`/api/watchlists/${active.id}/items/${encodeURIComponent(symbol)}`, { method: 'DELETE' }), `${symbol} הוסרה`);
  const move = (idx: number, dir: -1 | 1) => {
    if (!active) return;
    const next = [...symbols];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    // Optimistic update so the row moves instantly.
    mutate(
      (d) => d && { ...d, watchlists: d.watchlists.map((w) => (w.id === active.id ? { ...w, items: next.map((s, i) => ({ ...(w.items.find((x) => x.symbol === s) as WatchlistDTO['items'][number]), position: i })) } : w)) },
      { revalidate: false },
    );
    api(`/api/watchlists/${active.id}/items`, { method: 'PUT', body: { symbols: next } }).catch((e) => {
      toast(errMsg(e), 'error');
      mutate();
    });
  };
  const create = () => {
    const name = window.prompt('שם הרשימה החדשה:')?.trim();
    if (name)
      run(async () => {
        const r = await api<{ watchlist: WatchlistDTO }>('/api/watchlists', { method: 'POST', body: { name } });
        setActiveId(r.watchlist.id);
      }, 'הרשימה נוצרה');
  };
  const rename = () => {
    if (!active) return;
    const name = window.prompt('שם חדש:', active.name)?.trim();
    if (name && name !== active.name) run(() => api(`/api/watchlists/${active.id}`, { method: 'PATCH', body: { name } }), 'השם עודכן');
  };
  const del = () => {
    if (!active || !window.confirm(`למחוק את "${active.name}"?`)) return;
    run(async () => {
      await api(`/api/watchlists/${active.id}`, { method: 'DELETE' });
      setActiveId(null);
    }, 'הרשימה נמחקה');
  };
  const makeDefault = () => active && run(() => api('/api/settings', { method: 'PATCH', body: { defaultWatchlistId: active.id } }), 'נקבעה כברירת מחדל');

  if (error) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!data) return <LoadingBlock rows={6} />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="רשימות מעקב"
        action={
          <button className="btn-primary" onClick={create} disabled={busy}>
            <Icon name="plus" className="h-4 w-4" /> רשימה חדשה
          </button>
        }
      />
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {lists.map((w) => (
          <button key={w.id} onClick={() => setActiveId(w.id)} className={`chip shrink-0 ${w.id === active?.id ? 'chip-on' : ''}`}>
            {w.id === data.defaultWatchlistId && '⭐ '}
            {w.name} <span className="num ms-1 opacity-70">({w.items.length})</span>
          </button>
        ))}
      </div>
      {active && (
        <Card
          title={active.name}
          action={
            <div className="flex items-center gap-1">
              <button className={`btn-icon md:hidden ${editing ? 'text-accent' : ''}`} onClick={() => setEditing((e) => !e)} aria-label="מצב עריכה">
                <Icon name={editing ? 'check' : 'edit'} />
              </button>
              {data.defaultWatchlistId !== active.id && (
                <button className="btn-icon" onClick={makeDefault} aria-label="קבע כברירת מחדל" title="קבע כברירת מחדל">
                  <Icon name="star" />
                </button>
              )}
              <button className="btn-icon hidden md:inline-flex" onClick={rename} aria-label="שנה שם" title="שנה שם">
                <Icon name="edit" />
              </button>
              <button className="btn-icon hover:text-down" onClick={del} aria-label="מחק רשימה" title="מחק רשימה">
                <Icon name="trash" />
              </button>
            </div>
          }
        >
          <div className="mb-3">
            <SymbolSearch onSelect={add} autoFocus={params.get('add') === '1'} busy={busy} />
          </div>
          {editing && (
            <button className="btn-ghost mb-3 w-full md:hidden" onClick={rename}>
              <Icon name="edit" className="h-4 w-4" /> שנה שם רשימה
            </button>
          )}
          {!symbols.length ? (
            <EmptyState title="הרשימה ריקה" hint="חפש מניה למעלה." />
          ) : (
            <div className="-mx-2 divide-y divide-border">
              {symbols.map((s, i) => (
                <QuoteRow
                  key={s}
                  symbol={s}
                  quote={quotes[s]}
                  prediction={preds.data?.predictions[s]}
                  editing={editing}
                  onRemove={() => remove(s)}
                  onMoveUp={i > 0 ? () => move(i, -1) : undefined}
                  onMoveDown={i < symbols.length - 1 ? () => move(i, 1) : undefined}
                />
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export default function WatchlistsPage() {
  return (
    <Suspense fallback={<LoadingBlock rows={6} />}>
      <WatchlistsInner />
    </Suspense>
  );
}
