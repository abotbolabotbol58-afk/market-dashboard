'use client';
// Browser-side helpers: API calls, toasts, formatting.

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'אין חיבור לשרת. בדוק את החיבור לאינטרנט.');
  }
  if (res.status === 401 && typeof window !== 'undefined' && !url.startsWith('/api/auth/')) {
    window.location.href = '/login';
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `שגיאה (${res.status})`);
  return data as T;
}

export const fetcher = <T,>(url: string) => api<T>(url);

const API_CACHE = 'md-api-v1'; // offline copies of this user's data (public/sw.js)

export async function logout() {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  await window.caches?.delete(API_CACHE).catch(() => undefined);
  window.location.href = '/login';
}

export type ToastKind = 'info' | 'success' | 'error' | 'alert';
export function toast(message: string, kind: ToastKind = 'info') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('md-toast', { detail: { message, kind } }));
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : 'שגיאה לא צפויה';
}

/* ---------- formatting ---------- */
export function fmtPrice(n: number | null | undefined, digits?: number) {
  if (n == null || !Number.isFinite(n)) return '—';
  const d = digits ?? (Math.abs(n) >= 1000 ? 2 : Math.abs(n) < 1 ? 4 : 2);
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function fmtPct(n: number | null | undefined, digits = 2, sign = true) {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${sign && n > 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

export function fmtCompact(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return '—';
  return Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n);
}

export function fmtNum(n: number | null | undefined, digits = 2) {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function timeAgo(input: string | number | Date | null | undefined) {
  if (input == null) return '—';
  const t = new Date(input).getTime();
  if (!Number.isFinite(t)) return '—';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 45) return 'עכשיו';
  const m = Math.round(s / 60);
  if (m < 60) return `לפני ${m} ד׳`;
  const h = Math.round(m / 60);
  if (h < 24) return `לפני ${h} ש׳`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}

export function fmtDateTime(input: string | number | Date | null | undefined) {
  if (input == null) return '—';
  const d = new Date(input);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export const tone = (n: number | null | undefined) => (n == null || n === 0 ? 'text-muted' : n > 0 ? 'text-up' : 'text-down');

export const TREND_LABEL: Record<string, string> = {
  strong_up: 'עלייה חזקה',
  up: 'עלייה',
  sideways: 'דשדוש',
  down: 'ירידה',
  strong_down: 'ירידה חזקה',
};
export const REGIME_LABEL: Record<string, string> = { risk_on: 'Risk-On · שורי', neutral: 'ניטרלי', risk_off: 'Risk-Off · דובי' };
export const SIGNAL_LABEL: Record<string, string> = { bullish: 'שורי', bearish: 'דובי', neutral: 'ניטרלי' };
export const SENTIMENT_LABEL: Record<string, string> = { positive: 'חיובי', negative: 'שלילי', neutral: 'ניטרלי' };
export const IMPORTANCE_LABEL: Record<string, string> = { high: 'חשוב', medium: 'בינוני', low: 'רגיל' };

export function setTheme(theme: string) {
  try {
    localStorage.setItem('md-theme', theme);
  } catch {
    /* storage unavailable */
  }
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  window.dispatchEvent(new CustomEvent('md-theme'));
}
