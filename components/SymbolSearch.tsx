'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client';
import { normalizeSymbol } from '@/lib/symbols';
import { Icon } from './Icon';
import { Spinner } from './ui';

interface Result {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
}

export function SymbolSearch({ onSelect, placeholder = 'חפש מניה (NVDA, Tesla)', autoFocus = false, busy = false }: { onSelect: (symbol: string) => void; placeholder?: string; autoFocus?: boolean; busy?: boolean }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api<{ results: Result[] }>(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        setResults(r.results);
        setOpen(true);
      } catch {
        if (!ctrl.signal.aborted) setResults([]);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent | TouchEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, []);

  const pick = (s: string) => {
    onSelect(s);
    setQ('');
    setResults([]);
    setOpen(false);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const direct = normalizeSymbol(q);
    if (results[0]) pick(results[0].symbol);
    else if (direct) pick(direct);
  };

  return (
    <div ref={wrap} className="relative">
      <form onSubmit={submit} className="relative">
        <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-muted">
          {loading || busy ? <Spinner className="h-4 w-4" /> : <Icon name="search" className="h-4 w-4" />}
        </span>
        <input
          className="input ps-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          aria-label="חיפוש מניה"
        />
      </form>
      {open && results.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-40 mt-1 max-h-80 overflow-y-auto rounded-xl border border-border bg-surface shadow-xl">
          {results.map((r) => (
            <li key={r.symbol}>
              <button type="button" onClick={() => pick(r.symbol)} className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3 text-start hover:bg-surface2">
                <span className="min-w-0">
                  <span className="num block text-sm font-semibold">{r.symbol}</span>
                  <span className="block truncate text-xs text-muted">{r.name}</span>
                </span>
                <span className="shrink-0 text-[11px] text-muted">
                  {r.exchange} · {r.type}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
