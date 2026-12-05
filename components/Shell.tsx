'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import useSWR, { SWRConfig } from 'swr';
import { api, fetcher, fmtPrice, logout, setTheme, timeAgo, toast } from '@/lib/client';
import { isCarScreen } from '@/lib/platform';
import { INDEX_SYMBOLS } from '@/lib/symbols';
import { Icon } from './Icon';
import { LiveQuotesProvider, useLive, type ConnStatus } from './LiveQuotes';
import { Toasts } from './Toasts';
import { Change } from './ui';

const NAV = [
  { href: '/', label: 'דשבורד', icon: 'home' },
  { href: '/markets', label: 'שווקים', icon: 'markets' },
  { href: '/watchlists', label: 'רשימות מעקב', icon: 'list' },
  { href: '/x', label: 'פוסטים מ-X', icon: 'x' },
  { href: '/news', label: 'חדשות', icon: 'news' },
  { href: '/predictions', label: 'תחזיות AI', icon: 'brain' },
  { href: '/alerts', label: 'התראות', icon: 'bell' },
  { href: '/youtube', label: 'YouTube', icon: 'play' },
  { href: '/settings', label: 'הגדרות', icon: 'settings' },
];
type NavItem = { href: string; label: string; icon: string };
const ADMIN_NAV: NavItem = { href: '/admin', label: 'ניהול משתמשים', icon: 'users' };
const BOTTOM = ['/', '/watchlists', '/news', '/x'];

const STATUS: Record<ConnStatus, { label: string; cls: string }> = {
  live: { label: 'Live', cls: 'bg-up' },
  connecting: { label: 'מתחבר…', cls: 'bg-warn' },
  reconnecting: { label: 'מתחבר מחדש…', cls: 'bg-warn' },
  polling: { label: 'רענון כל 15 שנ׳', cls: 'bg-accent' },
  offline: { label: 'אין רשת', cls: 'bg-down' },
  paused: { label: 'מושהה', cls: 'bg-muted' },
};

function isActive(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
}

function ConnectionBadge() {
  const { status, lastUpdate } = useLive();
  const s = STATUS[status];
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((x) => x + 1), 10_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-muted" title={lastUpdate ? `עדכון אחרון ${timeAgo(lastUpdate)}` : ''}>
      <span className={`h-2 w-2 rounded-full ${s.cls} ${status === 'live' ? 'live-dot' : ''}`} />
      <span className="hidden sm:inline">{s.label}</span>
    </div>
  );
}

function Bell() {
  const { data, mutate } = useSWR<{ unread: number }>('/api/alerts/events?limit=1', fetcher, { refreshInterval: 60_000 });
  useEffect(() => {
    const h = () => mutate();
    window.addEventListener('md-alert-event', h);
    return () => window.removeEventListener('md-alert-event', h);
  }, [mutate]);
  const n = data?.unread ?? 0;
  return (
    <Link href="/alerts#events" className="btn-icon relative" aria-label={`התראות${n ? ` (${n} חדשות)` : ''}`}>
      <Icon name="bell" />
      {n > 0 && <span className="num absolute right-1.5 top-1.5 min-w-[18px] rounded-full bg-down px-1 text-center text-[10px] font-bold leading-[18px] text-white">{n > 99 ? '99+' : n}</span>}
    </Link>
  );
}

function MarketStrip() {
  const { quotes } = useLive();
  return (
    <div className="grid grid-cols-5 gap-1 px-2 pb-2 md:gap-2 md:px-0 md:pb-0">
      {INDEX_SYMBOLS.map((s) => {
        const q = quotes[s];
        const flip = s === 'VIX'; // rising VIX is bearish
        return (
          <Link key={s} href={`/stocks/${s}`} className="min-w-0 rounded-lg px-1.5 py-1 text-center hover:bg-surface2 md:px-3">
            <div className="text-[11px] font-semibold md:text-xs">{s}</div>
            <div className="num hidden text-xs md:block">{q ? fmtPrice(q.price) : '—'}</div>
            <div className={`text-[11px] md:text-xs ${flip && q ? (q.changePct > 0 ? '[&>span]:text-down' : '[&>span]:text-up') : ''}`}>
              <Change value={q?.changePct} />
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function Header() {
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1680px] items-center gap-2 px-3 py-1.5 md:px-6">
        <Link href="/" className="flex items-center gap-2 md:hidden">
          <img src="/icon-192.png" alt="" className="h-7 w-7 rounded-lg" />
          <span className="text-sm font-bold">Market</span>
        </Link>
        <div className="hidden min-w-0 flex-1 md:block">
          <MarketStrip />
        </div>
        <div className="ms-auto flex items-center gap-1">
          <ConnectionBadge />
          <Link href="/watchlists?add=1" className="btn-icon" aria-label="חיפוש מניה">
            <Icon name="search" />
          </Link>
          <Bell />
        </div>
      </div>
      <div className="short-landscape-hide md:hidden">
        <MarketStrip />
      </div>
    </header>
  );
}

function Sidebar({ path, onLogout, nav }: { path: string; onLogout: () => void; nav: NavItem[] }) {
  return (
    // Icons-only rail on tablets / small laptops (md–xl) so content gets the width; full labels from xl up.
    <aside className="no-scrollbar sticky top-0 hidden h-dvh w-[72px] shrink-0 flex-col overflow-y-auto border-e border-border bg-surface md:flex xl:w-60">
      <div className="flex items-center justify-center gap-2 py-4 xl:justify-start xl:px-5 xl:py-5">
        <img src="/icon-192.png" alt="" className="h-8 w-8 rounded-lg" />
        <div className="hidden xl:block">
          <div className="text-sm font-bold">Market Dashboard</div>
          <div className="text-[11px] text-muted">שוק ההון בזמן אמת</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 px-2 xl:px-3">
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            title={n.label}
            aria-label={n.label}
            className={`flex min-h-[44px] items-center justify-center gap-3 rounded-xl text-sm transition xl:justify-start xl:px-3 ${isActive(path, n.href) ? 'bg-accent/15 font-semibold text-accent' : 'text-muted hover:bg-surface2 hover:text-fg'}`}
          >
            <Icon name={n.icon} className="h-5 w-5 shrink-0 xl:h-[18px] xl:w-[18px]" />
            <span className="hidden xl:inline">{n.label}</span>
          </Link>
        ))}
      </nav>
      <button onClick={onLogout} title="התנתקות" aria-label="התנתקות" className="m-2 flex min-h-[44px] items-center justify-center gap-3 rounded-xl text-sm text-muted hover:bg-surface2 hover:text-fg xl:m-3 xl:justify-start xl:px-3">
        <Icon name="logout" className="h-5 w-5 shrink-0 xl:h-[18px] xl:w-[18px]" />
        <span className="hidden xl:inline">התנתקות</span>
      </button>
    </aside>
  );
}

function BottomNav({ path, nav }: { path: string; nav: NavItem[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const moreActive = !BOTTOM.some((h) => isActive(path, h));
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setOpen(false)}>
          <div className="pb-safe absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-border bg-surface p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
            <div className="grid grid-cols-3 gap-2 pb-[72px]">
              {nav.filter((n) => !BOTTOM.includes(n.href)).map((n) => (
                <Link key={n.href} href={n.href} className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl text-xs ${isActive(path, n.href) ? 'bg-accent/15 text-accent' : 'bg-surface2'}`}>
                  <Icon name={n.icon} />
                  {n.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
      <nav className="pb-safe px-safe fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface/95 backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-xl grid-cols-5">
          {nav.filter((n) => BOTTOM.includes(n.href)).map((n) => (
            <Link key={n.href} href={n.href} className={`flex h-[60px] flex-col items-center justify-center gap-1 text-[10px] ${isActive(path, n.href) ? 'text-accent' : 'text-muted'}`}>
              <Icon name={n.icon} />
              {n.label.replace('רשימות מעקב', 'רשימות').replace('פוסטים מ-X', 'X')}
            </Link>
          ))}
          <button onClick={() => setOpen((o) => !o)} className={`flex h-[60px] flex-col items-center justify-center gap-1 text-[10px] ${open || moreActive ? 'text-accent' : 'text-muted'}`} aria-expanded={open}>
            <Icon name="more" strokeWidth={3} />
            עוד
          </button>
        </div>
      </nav>
    </>
  );
}

/**
 * After a new deploy, apps that stay open (home-screen apps can live for days) switch to the new
 * version by themselves: checked on return to the app and every 10 minutes. Users stay logged in.
 */
function AutoUpdate() {
  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_BUILD_ID;
    let reloading = false;
    const check = async () => {
      if (reloading || document.visibilityState !== 'visible' || !mine) return;
      try {
        const r = await fetch('/api/version', { cache: 'no-store' });
        const { version } = (await r.json()) as { version: string };
        if (!version || version === mine) return;
        reloading = true;
        const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
        await reg?.update().catch(() => undefined);
        toast('🚀 גרסה חדשה זמינה, מתעדכן…', 'success');
        setTimeout(() => window.location.reload(), 1200);
      } catch {
        /* offline: try again later */
      }
    };
    const t = setInterval(check, 10 * 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return null;
}

function BackgroundJobs() {
  useEffect(() => {
    let stopped = false;
    const run = () => {
      if (document.visibilityState === 'visible') api('/api/jobs/tick', { method: 'POST' }).catch(() => undefined);
    };
    const first = setTimeout(run, 3000);
    const t = setInterval(() => !stopped && run(), 3 * 60_000);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return null;
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [isOwner, setIsOwner] = useState(false);
  const nav: NavItem[] = isOwner ? [...NAV, ADMIN_NAV] : NAV;

  // On the car screen the app opens straight into car mode (see lib/platform.ts).
  useEffect(() => {
    if (path === '/' && isCarScreen()) router.replace('/car');
  }, [path, router]);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    api<{ user: { theme: string; notifyInApp: boolean; isOwner?: boolean } | null }>('/api/auth/status')
      .then((r) => {
        if (!r.user) router.replace('/login');
        else {
          setTheme(r.user.theme);
          (window as unknown as { __mdNotifyInApp?: boolean }).__mdNotifyInApp = r.user.notifyInApp;
          setIsOwner(!!r.user.isOwner);
        }
      })
      .catch(() => undefined);
  }, [router]);

  return (
    <SWRConfig value={{ fetcher, revalidateOnFocus: true, shouldRetryOnError: true, errorRetryCount: 3, dedupingInterval: 3000 }}>
      <LiveQuotesProvider>
        <div className="px-safe flex min-h-dvh">
          <Sidebar path={path} onLogout={logout} nav={nav} />
          <div className="flex min-w-0 flex-1 flex-col">
            <Header />
            <main className="pb-nav mx-auto w-full min-w-0 max-w-[1680px] flex-1 px-3 pt-3 sm:px-4 sm:pt-4 md:px-6 md:pt-6">{children}</main>
          </div>
        </div>
        <BottomNav path={path} nav={nav} />
        <Toasts />
        <BackgroundJobs />
        <AutoUpdate />
      </LiveQuotesProvider>
    </SWRConfig>
  );
}
