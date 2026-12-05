'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SWRConfig } from 'swr';
import { Icon } from '@/components/Icon';
import { LiveQuotesProvider, useLive, useLiveQuotes } from '@/components/LiveQuotes';
import { fetcher, fmtPct, fmtPrice } from '@/lib/client';
import { useLatestPredictions, useWatchlists } from '@/lib/hooks';
import { setCarScreen } from '@/lib/platform';
import { speak, stopSpeaking } from '@/lib/speak';
import type { Quote } from '@/lib/types';

/*
 * Car mode: glanceable, big-type view for car head units (Android Auto via a browser app),
 * phones in a dash mount and tablets. Always dark, no navigation chrome, keeps the screen awake,
 * and a single large "read aloud" button so the driver never has to read while moving.
 */

const INDEXES = ['SPY', 'QQQ', 'IWM', 'VIX'] as const;
const STATE_HE: Record<string, string> = { regular: 'מסחר פתוח', pre: 'טרום מסחר', post: 'אחרי נעילה', closed: 'השוק סגור' };

function Tile({ sym, q, probUp }: { sym: string; q?: Quote; probUp?: number }) {
  const invert = sym === 'VIX'; // a rising VIX is bad news
  const pct = q?.changePct ?? 0;
  const good = invert ? pct < 0 : pct > 0;
  const color = !q || Math.abs(pct) < 0.005 ? 'text-white/70' : good ? 'text-emerald-400' : 'text-rose-400';
  const bg = !q || Math.abs(pct) < 0.005 ? 'bg-white/5' : good ? 'bg-emerald-500/10' : 'bg-rose-500/10';
  return (
    <Link href={`/stocks/${sym}`} className={`flex min-w-0 flex-col justify-between rounded-2xl p-[clamp(10px,2vmin,20px)] ${bg} active:scale-[0.98]`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="num truncate text-[clamp(18px,4.2vmin,40px)] font-bold">{sym}</span>
        {probUp != null && (
          <span className={`num text-[clamp(12px,2.4vmin,20px)] font-semibold ${probUp >= 0.5 ? 'text-emerald-300' : 'text-rose-300'}`}>
            AI {probUp >= 0.5 ? '↑' : '↓'}
            {Math.round(Math.max(probUp, 1 - probUp) * 100)}%
          </span>
        )}
      </div>
      <div className="num text-[clamp(20px,5vmin,48px)] font-semibold leading-tight">{fmtPrice(q?.price)}</div>
      <div className={`num text-[clamp(16px,3.6vmin,34px)] font-bold ${color}`}>{q ? fmtPct(q.changePct) : '—'}</div>
    </Link>
  );
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return <span className="num">{now ? now.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : ''}</span>;
}

function CarView() {
  const wl = useWatchlists();
  const list = wl.data?.watchlists.find((w) => w.id === wl.data?.defaultWatchlistId) ?? wl.data?.watchlists[0];
  const stocks = (list?.items.map((i) => i.symbol) ?? []).filter((s) => !(INDEXES as readonly string[]).includes(s)).slice(0, 8);
  const quotes = useLiveQuotes([...INDEXES, ...stocks]);
  const preds = useLatestPredictions(stocks);
  const { status } = useLive();
  const [speaking, setSpeaking] = useState(false);
  const [preview, setPreview] = useState(false);
  const state = quotes.SPY?.marketState;

  // Opened for real (not the preview from Settings) = this browser is the car screen: open here directly next time.
  useEffect(() => {
    const isPreview = new URLSearchParams(window.location.search).has('preview');
    setPreview(isPreview);
    if (!isPreview) setCarScreen(true);
  }, []);

  const exit = () => {
    if (!preview) setCarScreen(false);
    window.location.href = preview ? '/settings' : '/';
  };

  // Keep the screen on while car mode is open (where supported).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const acquire = () => nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    acquire();
    const onVis = () => document.visibilityState === 'visible' && acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => undefined);
      stopSpeaking();
    };
  }, []);

  const readAloud = async () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const res = await fetch('/api/voice', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      if (!speak(await res.text(), () => setSpeaking(false))) setSpeaking(false);
    } catch {
      setSpeaking(false);
      speak('לא הצלחתי לטעון את הסיכום. בדוק את החיבור לאינטרנט.');
    }
  };

  return (
    <div className="car-safe flex h-dvh flex-col gap-[clamp(8px,1.6vmin,16px)] overflow-hidden bg-[#05080b] text-white">
      <header className="flex shrink-0 items-center gap-3 text-[clamp(14px,2.8vmin,24px)]">
        <button onClick={exit} className="flex h-[clamp(44px,8vmin,64px)] w-[clamp(44px,8vmin,64px)] shrink-0 items-center justify-center rounded-2xl bg-white/10" aria-label={preview ? 'חזרה להגדרות' : 'יציאה ממצב רכב'}>
          <Icon name={preview ? 'close' : 'home'} className="h-1/2 w-1/2" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="font-bold">
            <Clock /> · {state ? STATE_HE[state] : '…'}
          </div>
          <div className="flex items-center gap-1.5 text-[0.7em] text-white/60">
            <span className={`h-2 w-2 rounded-full ${status === 'live' ? 'live-dot bg-emerald-400' : status === 'offline' ? 'bg-rose-400' : 'bg-amber-400'}`} />
            {status === 'live' ? 'חי' : status === 'offline' ? 'אין רשת' : 'מתעדכן'}
            {list && <span className="truncate">· {list.name}</span>}
          </div>
        </div>
        <button
          onClick={readAloud}
          className={`flex h-[clamp(52px,10vmin,84px)] shrink-0 items-center gap-2 rounded-2xl px-[clamp(14px,3vmin,28px)] text-[clamp(16px,3.2vmin,28px)] font-bold ${speaking ? 'bg-rose-500' : 'bg-emerald-500 text-black'}`}
        >
          <Icon name={speaking ? 'stop' : 'speaker'} className="h-[1.2em] w-[1.2em]" />
          {speaking ? 'עצור' : 'הקרא'}
        </button>
      </header>

      <div className="grid shrink-0 grid-cols-4 gap-[clamp(6px,1.4vmin,14px)]" style={{ height: stocks.length ? '34%' : '100%' }}>
        {INDEXES.map((s) => (
          <Tile key={s} sym={s} q={quotes[s]} />
        ))}
      </div>

      {stocks.length > 0 && (
        <div className="grid min-h-0 flex-1 auto-rows-fr gap-[clamp(6px,1.4vmin,14px)] [grid-template-columns:repeat(auto-fit,minmax(min(200px,45%),1fr))]">
          {stocks.map((s) => (
            <Tile key={s} sym={s} q={quotes[s]} probUp={preds.data?.predictions[s]?.probUp} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function CarPage() {
  return (
    <SWRConfig value={{ fetcher, revalidateOnFocus: true, errorRetryCount: 3 }}>
      <LiveQuotesProvider>
        <CarView />
      </LiveQuotesProvider>
    </SWRConfig>
  );
}
