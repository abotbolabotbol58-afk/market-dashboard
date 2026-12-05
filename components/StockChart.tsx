'use client';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { ema, macd, rsi, sma, vwap, type Series } from '@/lib/indicators';
import type { CandleSeries, Quote, Timeframe } from '@/lib/types';
import { TIMEFRAMES } from '@/lib/types';
import { Icon } from './Icon';
import { ErrorState, Segmented, Skeleton } from './ui';

type Ind = 'volume' | 'ema20' | 'sma50' | 'sma200' | 'vwap' | 'rsi' | 'macd';
const IND_LABELS: Record<Ind, string> = { volume: 'Volume', ema20: 'EMA 20', sma50: 'SMA 50', sma200: 'SMA 200', vwap: 'VWAP', rsi: 'RSI', macd: 'MACD' };
const IND_COLORS = { ema20: '#f5a623', sma50: '#6091ff', sma200: '#c084fc', vwap: '#22d3ee', rsi: '#a78bfa', macd: '#6091ff', signal: '#f5a623' };
const STORE_KEY = 'md-chart-indicators';

function cssColor(name: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `rgb(${v.split(/\s+/).join(',')})` : '#888';
}

const withAlpha = (rgb: string, a: number) => rgb.replace('rgb(', 'rgba(').replace(')', `,${a})`);

function lineData(times: UTCTimestamp[], s: Series) {
  return times.map((time, i) => (s[i] == null ? { time } : { time, value: s[i] as number }));
}

export function StockChart({ symbol, quote, defaultTf = '1D' }: { symbol: string; quote?: Quote; defaultTf?: Timeframe }) {
  const [tf, setTf] = useState<Timeframe>(defaultTf);
  const [inds, setInds] = useState<Ind[]>(['volume', 'ema20', 'sma50']);
  const [themeTick, setThemeTick] = useState(0);
  const [vh, setVh] = useState(800);
  const [full, setFull] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  const { data, error, isLoading, mutate } = useSWR<CandleSeries>(`/api/candles?symbol=${encodeURIComponent(symbol)}&tf=${tf}`, {
    refreshInterval: tf === '1D' ? 30_000 : tf === '5D' ? 120_000 : 0,
  });

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
      if (Array.isArray(saved)) setInds(saved.filter((x) => x in IND_LABELS));
    } catch {
      /* ignore */
    }
    const h = () => setThemeTick((t) => t + 1);
    window.addEventListener('md-theme', h);
    return () => window.removeEventListener('md-theme', h);
  }, []);

  const toggle = (i: Ind) => {
    setInds((cur) => {
      const next = cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i];
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const intraday = tf === '1D' || tf === '5D' || tf === '1M';

  // (Re)build the chart whenever data, indicators or theme change.
  useEffect(() => {
    const el = box.current;
    if (!el || !data || !data.candles.length) return;
    const up = cssColor('--up');
    const down = cssColor('--down');
    const fg = cssColor('--muted');
    const grid = cssColor('--border');

    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: fg, fontFamily: 'Heebo, system-ui, sans-serif', attributionLogo: false, panes: { separatorColor: grid } },
      grid: { vertLines: { color: withAlpha(grid, 0.5) }, horzLines: { color: withAlpha(grid, 0.5) } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: grid },
      timeScale: { borderColor: grid, timeVisible: intraday, secondsVisible: false, rightOffset: 4 },
      // Horizontal drag pans the chart; vertical drag scrolls the page (important on iPhone).
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    });
    chartRef.current = chart;

    const off = data.gmtoffset;
    const times = data.candles.map((c) => (c.time + off) as UTCTimestamp);
    const closes = data.candles.map((c) => c.close);

    const candles = chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, borderVisible: false, wickUpColor: up, wickDownColor: down });
    candles.setData(data.candles.map((c, i) => ({ time: times[i], open: c.open, high: c.high, low: c.low, close: c.close })));
    candleRef.current = candles;

    if (inds.includes('volume')) {
      const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      const upA = withAlpha(up, 0.45);
      const downA = withAlpha(down, 0.45);
      vol.setData(data.candles.map((c, i) => ({ time: times[i], value: c.volume, color: c.close >= c.open ? upA : downA })));
    }
    const overlay = (key: 'ema20' | 'sma50' | 'sma200' | 'vwap', s: Series) => {
      const ser = chart.addSeries(LineSeries, { color: IND_COLORS[key], lineWidth: 2, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
      ser.setData(lineData(times, s));
    };
    if (inds.includes('ema20')) overlay('ema20', ema(closes, 20));
    if (inds.includes('sma50')) overlay('sma50', sma(closes, 50));
    if (inds.includes('sma200')) overlay('sma200', sma(closes, 200));
    if (inds.includes('vwap') && intraday) overlay('vwap', vwap(data.candles, off));

    let pane = 1;
    if (inds.includes('rsi')) {
      const r = chart.addSeries(LineSeries, { color: IND_COLORS.rsi, lineWidth: 2, priceLineVisible: false }, pane);
      r.setData(lineData(times, rsi(closes, 14)));
      r.createPriceLine({ price: 70, color: down, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
      r.createPriceLine({ price: 30, color: up, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
      pane++;
    }
    if (inds.includes('macd')) {
      const m = macd(closes);
      const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
      hist.setData(times.map((time, i) => (m.hist[i] == null ? { time } : { time, value: m.hist[i] as number, color: (m.hist[i] as number) >= 0 ? up : down })));
      const line = chart.addSeries(LineSeries, { color: IND_COLORS.macd, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, pane);
      line.setData(lineData(times, m.line));
      const sig = chart.addSeries(LineSeries, { color: IND_COLORS.signal, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, pane);
      sig.setData(lineData(times, m.signal));
      pane++;
    }
    const panes = chart.panes();
    panes.forEach((p, i) => p.setStretchFactor(i === 0 ? 3 : 1));

    chart.timeScale().fitContent();
    return () => {
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
    };
  }, [data, inds, themeTick, intraday]);

  // Live-update the last candle from the streaming quote (intraday views).
  useEffect(() => {
    const s = candleRef.current;
    if (!s || !data || !quote || !intraday || !data.candles.length) return;
    const lastC = data.candles[data.candles.length - 1];
    const price = quote.extPrice ?? quote.price;
    if (!price || quote.lastTradeTime < lastC.time) return;
    try {
      s.update({ time: (lastC.time + data.gmtoffset) as UTCTimestamp, open: lastC.open, high: Math.max(lastC.high, price), low: Math.min(lastC.low, price), close: price });
    } catch {
      /* chart was rebuilt */
    }
  }, [quote, data, intraday]);

  // Track the viewport so the chart scales with the screen (small phone → large desktop) and rotation.
  useEffect(() => {
    const h = () => setVh(window.innerHeight);
    h();
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);
  // Full-screen mode (CSS overlay, so it also works on iPhone where the Fullscreen API is unavailable).
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
    };
  }, [full]);

  const paneCount = 1 + (inds.includes('rsi') ? 1 : 0) + (inds.includes('macd') ? 1 : 0);
  const base = Math.round(Math.min(560, Math.max(260, vh * 0.45)));
  const height = base + (paneCount - 1) * 110;

  return (
    <div className={full ? 'pt-safe pb-safe px-safe fixed inset-0 z-[60] flex flex-col bg-bg p-3' : 'min-w-0'}>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-1">
          <Segmented options={TIMEFRAMES.map((t) => ({ value: t, label: t }))} value={tf} onChange={setTf} />
          <button className="btn-icon" onClick={() => setFull((f) => !f)} aria-label={full ? 'סגור מסך מלא' : 'גרף במסך מלא'} title={full ? 'סגור (Esc)' : 'מסך מלא'}>
            <Icon name={full ? 'close' : 'expand'} />
          </button>
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {(Object.keys(IND_LABELS) as Ind[]).map((i) => (
            <button key={i} onClick={() => toggle(i)} className={`chip shrink-0 ${inds.includes(i) ? 'chip-on' : ''}`} disabled={i === 'vwap' && !intraday}>
              {IND_LABELS[i]}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => mutate()} />
      ) : isLoading && !data ? (
        <Skeleton className="h-[320px] w-full" />
      ) : data && !data.candles.length ? (
        <div className="py-16 text-center text-sm text-muted">אין נתוני גרף לטווח הזה</div>
      ) : null}
      <div ref={box} className={`w-full touch-pan-y ${full ? 'min-h-0 flex-1' : ''}`} style={full ? undefined : { height: data?.candles.length ? height : 0 }} dir="ltr" />
    </div>
  );
}
