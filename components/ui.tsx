'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { fmtPct, IMPORTANCE_LABEL, SENTIMENT_LABEL, tone } from '@/lib/client';
import { Icon } from './Icon';

export function Card({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card min-w-0 p-4 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="truncate text-sm font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold md:text-2xl">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-muted">{subtitle}</div>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} role="status" aria-label="טוען" />;
}

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-surface2 ${className}`} />;
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <div className="text-sm font-medium">{title}</div>
      {hint && <div className="max-w-sm text-xs text-muted">{hint}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'שגיאה בטעינת הנתונים';
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-down/30 bg-down/5 p-5 text-center">
      <div className="text-sm text-down">{msg}</div>
      {onRetry && (
        <button className="btn-ghost" onClick={onRetry}>
          <Icon name="refresh" className="h-4 w-4" /> נסה שוב
        </button>
      )}
    </div>
  );
}

export function Change({ value, className = '' }: { value: number | null | undefined; className?: string }) {
  return <span className={`num font-medium ${tone(value)} ${className}`}>{fmtPct(value)}</span>;
}

export function SentimentBadge({ label, score }: { label: string; score?: number }) {
  const cls = label === 'positive' ? 'bg-up/15 text-up' : label === 'negative' ? 'bg-down/15 text-down' : 'bg-surface2 text-muted';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      {SENTIMENT_LABEL[label] ?? label}
      {score != null && <span className="num">{score.toFixed(2)}</span>}
    </span>
  );
}

export function ImportanceBadge({ level }: { level: string }) {
  if (level === 'low') return null;
  const cls = level === 'high' ? 'bg-warn/15 text-warn' : 'bg-accent/10 text-accent';
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{IMPORTANCE_LABEL[level] ?? level}</span>;
}

export function TickerChips({ field }: { field: string }) {
  const list = field.split(',').filter(Boolean);
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {list.map((t) => (
        <Link key={t} href={`/stocks/${encodeURIComponent(t)}`} className="num rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-semibold text-accent hover:underline">
          ${t}
        </Link>
      ))}
    </div>
  );
}

export function ProbabilityBar({ probUp, confidence, compact = false }: { probUp: number; confidence?: number; compact?: boolean }) {
  const up = Math.round(probUp * 100);
  return (
    <div className="min-w-0">
      {!compact && (
        <div className="mb-1 flex justify-between text-xs">
          <span className="text-up">עלייה {up}%</span>
          <span className="text-down">ירידה {100 - up}%</span>
        </div>
      )}
      <div className="flex h-2 overflow-hidden rounded-full bg-down/70" dir="rtl" role="img" aria-label={`הסתברות עלייה ${up}%`}>
        <div className="h-full bg-up" style={{ width: `${up}%` }} />
      </div>
      {!compact && confidence != null && <div className="mt-1 text-[11px] text-muted">ביטחון: {Math.round(confidence * 100)}%</div>}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface2 p-3">
      <div className="label truncate">{label}</div>
      <div className="num mt-1 truncate text-sm font-semibold">{value}</div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-muted">{sub}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-medium transition ${value === o.value ? 'bg-surface text-fg shadow' : 'text-muted hover:text-fg'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
