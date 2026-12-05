'use client';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, toast } from '@/lib/client';
import { INDEX_SYMBOLS } from '@/lib/symbols';
import type { Quote } from '@/lib/types';

export type ConnStatus = 'connecting' | 'live' | 'reconnecting' | 'polling' | 'offline' | 'paused';

interface Ctx {
  quotes: Record<string, Quote>;
  status: ConnStatus;
  lastUpdate: number | null;
  register: (id: string, symbols: string[]) => void;
  unregister: (id: string) => void;
}

const LiveCtx = createContext<Ctx | null>(null);
const POLL_MS = 15_000;
const MAX_STREAM_ERRORS = 4;

/**
 * One shared live-data connection for the whole app.
 * Primary: Server-Sent Events (/api/stream). Fallback: polling /api/quotes.
 * Pauses while the tab is hidden (saves iPhone battery) and resumes on focus / network return.
 */
export function LiveQuotesProvider({ children }: { children: ReactNode }) {
  const [registry, setRegistry] = useState<Record<string, string[]>>({ base: [...INDEX_SYMBOLS] });
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [status, setStatus] = useState<ConnStatus>('connecting');
  const [lastUpdate, setLastUpdate] = useState<number | null>(null);
  const [epoch, setEpoch] = useState(0); // bump to force a reconnect

  const key = useMemo(() => [...new Set(Object.values(registry).flat())].sort().join(','), [registry]);
  const [debouncedKey, setDebouncedKey] = useState(key);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedKey(key), 250);
    return () => clearTimeout(t);
  }, [key]);

  const register = useCallback((id: string, symbols: string[]) => {
    setRegistry((r) => {
      const next = [...new Set(symbols)].sort();
      if ((r[id] ?? []).join(',') === next.join(',')) return r;
      return { ...r, [id]: next };
    });
  }, []);
  const unregister = useCallback((id: string) => {
    setRegistry((r) => {
      if (!(id in r)) return r;
      const { [id]: _, ...rest } = r;
      return rest;
    });
  }, []);

  const readySent = useRef(false);
  const merge = useCallback((q: Record<string, Quote>) => {
    setQuotes((prev) => ({ ...prev, ...q }));
    setLastUpdate(Date.now());
    // First live data: lets the loading screen finish.
    if (!readySent.current) {
      readySent.current = true;
      window.dispatchEvent(new Event('md-ready'));
    }
  }, []);

  const errorsRef = useRef(0);

  useEffect(() => {
    if (!debouncedKey) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      setStatus('paused');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatus('offline');
      return;
    }
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | undefined;
    let retryStream: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const doPoll = async () => {
      try {
        const r = await api<{ quotes: Record<string, Quote> }>(`/api/quotes?symbols=${encodeURIComponent(debouncedKey)}`);
        if (!disposed) {
          merge(r.quotes);
          setStatus('polling');
        }
      } catch {
        if (!disposed) setStatus('reconnecting');
      }
    };

    const startPolling = () => {
      es?.close();
      es = null;
      setStatus('polling');
      doPoll();
      poll = setInterval(doPoll, POLL_MS);
      // Periodically try to go back to streaming.
      retryStream = setTimeout(() => {
        errorsRef.current = 0;
        setEpoch((e) => e + 1);
      }, 60_000);
    };

    if (typeof EventSource === 'undefined' || errorsRef.current >= MAX_STREAM_ERRORS) {
      startPolling();
    } else {
      setStatus((s) => (s === 'live' ? 'live' : 'connecting'));
      es = new EventSource(`/api/stream?symbols=${encodeURIComponent(debouncedKey)}`);
      es.addEventListener('quotes', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { quotes: Record<string, Quote> };
          merge(data.quotes);
          errorsRef.current = 0;
          setStatus('live');
        } catch {
          /* malformed frame */
        }
      });
      es.addEventListener('alerts', (ev) => {
        try {
          const events = JSON.parse((ev as MessageEvent).data) as { message: string }[];
          const inApp = (window as unknown as { __mdNotifyInApp?: boolean }).__mdNotifyInApp !== false;
          for (const e of events) {
            if (inApp) toast(e.message, 'alert');
            window.dispatchEvent(new CustomEvent('md-alert-event'));
          }
        } catch {
          /* ignore */
        }
      });
      es.onopen = () => setStatus((s) => (s === 'live' ? s : 'connecting'));
      es.onerror = () => {
        if (disposed) return;
        errorsRef.current++;
        // A normal server-side close also lands here; EventSource reconnects by itself.
        if (errorsRef.current >= MAX_STREAM_ERRORS) startPolling();
        else setStatus('reconnecting');
      };
    }

    return () => {
      disposed = true;
      es?.close();
      if (poll) clearInterval(poll);
      if (retryStream) clearTimeout(retryStream);
    };
  }, [debouncedKey, epoch, merge]);

  // Pause when hidden, resume when visible / online.
  useEffect(() => {
    const bump = () => setEpoch((e) => e + 1);
    const onVis = () => bump();
    const onOffline = () => setStatus('offline');
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', bump);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pageshow', bump);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', bump);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('pageshow', bump);
    };
  }, []);

  const value = useMemo(() => ({ quotes, status, lastUpdate, register, unregister }), [quotes, status, lastUpdate, register, unregister]);
  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>;
}

export function useLive() {
  const c = useContext(LiveCtx);
  if (!c) throw new Error('useLive must be used inside LiveQuotesProvider');
  return c;
}

/** Subscribes the calling component to live quotes for `symbols`. */
export function useLiveQuotes(symbols: string[]) {
  const id = useId();
  const { quotes, register, unregister } = useLive();
  const key = symbols.join(',');
  useEffect(() => {
    register(id, key ? key.split(',') : []);
  }, [id, key, register]);
  useEffect(() => () => unregister(id), [id, unregister]);
  return quotes;
}
