'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { fmtCompact, fmtPct, fmtPrice, tone } from '@/lib/client';
import type { Quote } from '@/lib/types';
import { Icon } from './Icon';
import { Change, ProbabilityBar } from './ui';

export interface RowPrediction {
  probUp: number;
  confidence: number;
  signal: string;
}

function useFlash(value: number | undefined) {
  const prev = useRef(value);
  const [cls, setCls] = useState('');
  useEffect(() => {
    if (value != null && prev.current != null && value !== prev.current) {
      setCls(value > prev.current ? 'flash-up' : 'flash-down');
      const t = setTimeout(() => setCls(''), 900);
      prev.current = value;
      return () => clearTimeout(t);
    }
    prev.current = value;
  }, [value]);
  return cls;
}

export function QuoteRow({
  symbol,
  quote,
  prediction,
  onRemove,
  onMoveUp,
  onMoveDown,
  editing = false,
}: {
  editing?: boolean;
  symbol: string;
  quote?: Quote;
  prediction?: RowPrediction;
  onRemove?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const flash = useFlash(quote?.price);
  // Swipe-to-reveal delete on touch devices (swipe toward the start edge).
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const horizontal = useRef(false);

  const onTouchStart = (e: React.TouchEvent) => {
    if (!onRemove) return;
    start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    horizontal.current = false;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!start.current) return;
    const mx = e.touches[0].clientX - start.current.x;
    const my = e.touches[0].clientY - start.current.y;
    if (!horizontal.current && Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my)) horizontal.current = true;
    if (horizontal.current) setDx(Math.max(0, Math.min(96, mx))); // RTL: swipe right reveals delete on the left
  };
  const onTouchEnd = () => {
    start.current = null;
    setDx((d) => (d > 48 ? 96 : 0));
  };

  return (
    <div className="relative overflow-hidden rounded-xl">
      {onRemove && dx > 0 && (
        <button onClick={onRemove} className="absolute inset-y-0 left-0 flex w-24 items-center justify-center bg-down text-sm font-medium text-white md:hidden" aria-label={`הסר ${symbol}`} tabIndex={dx ? 0 : -1}>
          <Icon name="trash" className="h-5 w-5" />
        </button>
      )}
      <div
        className={`relative flex min-h-[64px] items-center gap-3 bg-surface px-3 py-2 transition-transform`}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <Link href={`/stocks/${encodeURIComponent(symbol)}`} className="flex min-w-0 flex-1 items-center gap-3" onClick={(e) => dx && (e.preventDefault(), setDx(0))}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="num text-sm font-bold">{symbol}</span>
              {quote?.delayed && <span className="rounded bg-warn/15 px-1 text-[10px] text-warn">מושהה</span>}
            </div>
            <div className="truncate text-xs text-muted" dir="auto">
              {quote?.name ?? '…'}
            </div>
            {prediction && (
              <div className={`mt-0.5 text-[10px] sm:hidden ${prediction.probUp >= 0.5 ? 'text-up' : 'text-down'}`}>
                AI: {prediction.probUp >= 0.5 ? '↑' : '↓'} <span className="num">{Math.round(Math.max(prediction.probUp, 1 - prediction.probUp) * 100)}%</span>
              </div>
            )}
          </div>
          <div className="hidden w-28 shrink-0 text-xs text-muted lg:block">
            <div>
              Vol <span className="num">{fmtCompact(quote?.volume)}</span>
            </div>
            <div>
              RVOL <span className={`num ${quote?.relativeVolume && quote.relativeVolume > 1.5 ? 'text-warn' : ''}`}>{quote?.relativeVolume != null ? quote.relativeVolume.toFixed(2) : '—'}</span>
            </div>
          </div>
          {prediction && (
            <div className="hidden w-28 shrink-0 sm:block">
              <ProbabilityBar probUp={prediction.probUp} compact />
              <div className="mt-1 text-[10px] text-muted">
                ↑ <span className="num">{Math.round(prediction.probUp * 100)}%</span> · ביטחון <span className="num">{Math.round(prediction.confidence * 100)}%</span>
              </div>
            </div>
          )}
          <div className="w-24 shrink-0 text-end">
            <div className={`num rounded px-1 text-sm font-semibold ${flash}`}>{fmtPrice(quote?.price)}</div>
            <Change value={quote?.changePct} className="text-xs" />
            {quote?.extPrice != null && quote.extSession && (
              <div className="text-[10px] text-muted">
                {quote.extSession === 'pre' ? 'Pre' : 'AH'} <span className={`num ${tone(quote.extChangePct)}`}>{fmtPct(quote.extChangePct)}</span>
              </div>
            )}
          </div>
        </Link>
        {(onMoveUp || onMoveDown || onRemove) && (
          <div className={`${editing ? 'flex' : 'hidden md:flex'} shrink-0 items-center`}>
            {onMoveUp && (
              <button className="btn-icon h-9 w-9" onClick={onMoveUp} aria-label="הזז למעלה">
                <Icon name="up" className="h-4 w-4" />
              </button>
            )}
            {onMoveDown && (
              <button className="btn-icon h-9 w-9" onClick={onMoveDown} aria-label="הזז למטה">
                <Icon name="down" className="h-4 w-4" />
              </button>
            )}
            {onRemove && (
              <button className="btn-icon h-9 w-9 hover:text-down" onClick={onRemove} aria-label={`הסר ${symbol}`}>
                <Icon name="trash" className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
