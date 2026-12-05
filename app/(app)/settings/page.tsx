'use client';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { CarSetup } from '@/components/CarSetup';
import { Icon } from '@/components/Icon';
import { Card, ErrorState, LoadingBlock, PageHeader, Segmented, Spinner } from '@/components/ui';
import { api, errMsg, logout, setTheme, timeAgo, toast } from '@/lib/client';
import { useMe, useWatchlists } from '@/lib/hooks';
import { usePlatform } from '@/lib/platform';
import { TIMEFRAMES, type Timeframe } from '@/lib/types';

interface UserDTO {
  email: string;
  name: string | null;
  role: string;
  theme: 'dark' | 'light' | 'system';
  defaultWatchlistId: string | null;
  defaultTimeframe: Timeframe;
  notifyInApp: boolean;
  notifyPush: boolean;
  alertCooldownMin: number;
  digestEnabled: boolean;
  digestTimes: string;
  voiceEnabled: boolean;
}
interface Health {
  checks: { name: string; status: 'ok' | 'error' | 'disabled'; latencyMs: number | null; message: string }[];
  jobs: { key: string; lastRunAt: string; lastStatus: string; lastError: string | null }[];
}

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

const JOB_LABEL: Record<string, string> = { news: 'חדשות', x: 'X', mirrors: 'Bluesky / Telegram', youtube: 'YouTube', snapshot: 'מצב שוק', predictions: 'תחזיות', outcomes: 'בדיקת תוצאות', alerts: 'התראות', cleanup: 'ניקוי נתונים ישנים' };

export default function SettingsPage() {
  const settings = useSWR<{ user: UserDTO; pushAvailable: boolean }>('/api/settings');
  const wl = useWatchlists();
  const { isOwner } = useMe();
  // System status is for the site owner only.
  const health = useSWR<Health>(isOwner ? '/api/health' : null);
  const platform = usePlatform();
  const [pushState, setPushState] = useState<'unsupported' | 'idle' | 'subscribed' | 'busy' | 'denied'>('idle');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setPushState('unsupported');
      return;
    }
    if (Notification.permission === 'denied') setPushState('denied');
    navigator.serviceWorker.ready.then((reg) => reg.pushManager.getSubscription()).then((sub) => sub && setPushState('subscribed')).catch(() => undefined);
  }, []);

  const save = async (patch: Partial<UserDTO>) => {
    try {
      await api('/api/settings', { method: 'PATCH', body: patch });
      if (patch.theme) setTheme(patch.theme);
      await settings.mutate();
      toast('נשמר', 'success');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const enablePush = async () => {
    setPushState('busy');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setPushState(perm === 'denied' ? 'denied' : 'idle');
        return;
      }
      const { publicKey } = await api<{ publicKey: string | null }>('/api/push');
      if (!publicKey) throw new Error('השרת לא הוגדר ל-Push (חסרים VAPID keys)');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      await api('/api/push', { method: 'POST', body: sub.toJSON() });
      setPushState('subscribed');
      toast('התראות Push הופעלו', 'success');
      settings.mutate();
    } catch (e) {
      setPushState('idle');
      toast(errMsg(e), 'error');
    }
  };

  const disablePush = async () => {
    setPushState('busy');
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api('/api/push', { method: 'DELETE', body: { endpoint: sub.endpoint } });
        await sub.unsubscribe();
      }
      await save({ notifyPush: false });
    } finally {
      setPushState('idle');
    }
  };

  if (settings.error) return <ErrorState error={settings.error} onRetry={() => settings.mutate()} />;
  if (!settings.data) return <LoadingBlock rows={6} />;
  const u = settings.data.user;

  return (
    <div className="space-y-4">
      <PageHeader title="הגדרות" subtitle={u.email} />
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card title="תצוגה">
          <div className="space-y-4">
            <div>
              <div className="label mb-1">ערכת נושא</div>
              <Segmented value={u.theme} onChange={(theme) => save({ theme })} options={[{ value: 'dark', label: 'כהה' }, { value: 'light', label: 'בהיר' }, { value: 'system', label: 'לפי המכשיר' }]} />
            </div>
            <div>
              <div className="label mb-1">טווח גרף ברירת מחדל</div>
              <Segmented value={u.defaultTimeframe} onChange={(defaultTimeframe) => save({ defaultTimeframe })} options={TIMEFRAMES.map((t) => ({ value: t, label: t }))} />
            </div>
            <label className="block">
              <div className="label mb-1">רשימה ראשית</div>
              <select className="input" value={u.defaultWatchlistId ?? ''} onChange={(e) => save({ defaultWatchlistId: e.target.value || null })}>
                {wl.data?.watchlists.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </Card>

        <Card title="התראות">
          <div className="space-y-4">
            <label className="flex min-h-[44px] items-center justify-between gap-3">
              <span className="text-sm">הודעות בתוך האפליקציה</span>
              <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={u.notifyInApp} onChange={(e) => save({ notifyInApp: e.target.checked })} />
            </label>
            <div className="rounded-xl bg-surface2 p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">התראות לטלפון</div>
                  <div className="text-[11px] text-muted">גם כשהאפליקציה סגורה</div>
                </div>
                {pushState === 'subscribed' ? (
                  <button className="btn-ghost shrink-0" onClick={disablePush}>
                    כבה
                  </button>
                ) : (
                  <button className="btn-primary shrink-0" onClick={enablePush} disabled={pushState === 'busy' || pushState === 'unsupported' || pushState === 'denied' || !settings.data.pushAvailable}>
                    {pushState === 'busy' ? <Spinner className="h-4 w-4" /> : 'הפעל'}
                  </button>
                )}
              </div>
              {pushState === 'subscribed' && (
                <button
                  className="btn-ghost mt-3 w-full"
                  onClick={async () => {
                    try {
                      const r = await api<{ sent: number }>('/api/push/test', { method: 'POST' });
                      toast(`נשלחה התראת בדיקה ל-${r.sent} מכשירים`, 'success');
                    } catch (e) {
                      toast(errMsg(e), 'error');
                    }
                  }}
                >
                  <Icon name="bell" className="h-4 w-4" /> שלח התראת בדיקה
                </button>
              )}
              {!settings.data.pushAvailable && <div className="mt-2 text-[11px] text-warn">התראות לא הוגדרו בשרת.</div>}
              {pushState === 'unsupported' && (
                <div className="mt-2 text-[11px] text-warn">
                  {platform === 'ios'
                    ? 'קודם התקן: Safari ← שתף ← "הוסף למסך הבית", ופתח משם.'
                    : platform === 'android'
                      ? 'קודם התקן: Chrome ← ⋮ ← "התקנת אפליקציה", ופתח משם.'
                      : 'הדפדפן לא תומך בהתראות. נסה Chrome, Edge או Safari.'}
                </div>
              )}
              {pushState === 'denied' && <div className="mt-2 text-[11px] text-down">ההרשאה נחסמה. אפשר אותה בהגדרות המכשיר.</div>}
            </div>
            <div className="rounded-xl bg-surface2 p-3">
              <label className="flex min-h-[44px] items-center justify-between gap-3">
                <span>
                  <span className="block text-sm font-medium">📊 סיכום מניות יומי</span>
                  <span className="block text-[11px] text-muted">בימי מסחר, בשעות שתבחר</span>
                </span>
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-[rgb(var(--accent))]" checked={u.digestEnabled} onChange={(e) => save({ digestEnabled: e.target.checked })} />
              </label>
              {u.digestEnabled && (
                <>
                  <div className="label mb-1 mt-2">שעות (שעון ישראל)</div>
                  <input
                    key={u.digestTimes}
                    className="input"
                    dir="ltr"
                    defaultValue={u.digestTimes.split(',').join(', ')}
                    placeholder="16:15, 20:30, 22:50"
                    inputMode="numeric"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v.replace(/\s/g, '') !== u.digestTimes) save({ digestTimes: v });
                    }}
                  />
                  {pushState === 'subscribed' ? (
                    <button
                      className="btn-ghost mt-2 w-full"
                      onClick={async () => {
                        try {
                          await api('/api/push/digest', { method: 'POST' });
                          toast('נשלח סיכום לבדיקה', 'success');
                        } catch (e) {
                          toast(errMsg(e), 'error');
                        }
                      }}
                    >
                      📊 שלח סיכום עכשיו
                    </button>
                  ) : (
                    <div className="mt-2 text-[11px] text-warn">צריך להפעיל קודם התראות לטלפון.</div>
                  )}
                </>
              )}
            </div>
            <label className="block">
              <div className="label mb-1">דקות בין התראות חוזרות</div>
              <input className="input" type="number" min={1} max={1440} defaultValue={u.alertCooldownMin} dir="ltr" onBlur={(e) => Number(e.target.value) !== u.alertCooldownMin && save({ alertCooldownMin: Math.max(1, Math.min(1440, Math.round(Number(e.target.value) || 60))) })} />
            </label>
          </div>
        </Card>

        <CarSetup voiceEnabled={u.voiceEnabled} onChange={() => settings.mutate()} />

        {isOwner && (
        <Card
          title="מצב המערכת"
          className="lg:col-span-2"
          action={
            <button className="btn-icon" onClick={() => health.mutate()} aria-label="בדוק שוב">
              {health.isValidating ? <Spinner className="h-4 w-4" /> : <Icon name="refresh" />}
            </button>
          }
        >
          {health.error ? (
            <ErrorState error={health.error} onRetry={() => health.mutate()} />
          ) : !health.data ? (
            <LoadingBlock rows={5} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <ul className="space-y-2">
                {health.data.checks.map((c) => (
                  <li key={c.name} className="flex items-start gap-3 rounded-xl bg-surface2 p-3">
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${c.status === 'ok' ? 'bg-up' : c.status === 'error' ? 'bg-down' : 'bg-muted'}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2 text-sm font-medium">
                        <span>{c.name}</span>
                        {c.latencyMs != null && <span className="num text-[11px] text-muted">{c.latencyMs}ms</span>}
                      </div>
                      <div className={`break-words text-[11px] ${c.status === 'error' ? 'text-down' : 'text-muted'}`}>{c.message}</div>
                    </div>
                  </li>
                ))}
              </ul>
              <div>
                <div className="label mb-2">משימות רקע</div>
                <ul className="space-y-2">
                  {health.data.jobs.some((j) => JOB_LABEL[j.key]) ? (
                    health.data.jobs.filter((j) => JOB_LABEL[j.key]).map((j) => (
                      <li key={j.key} className="flex items-center justify-between gap-2 rounded-xl bg-surface2 p-3 text-sm">
                        <span>{JOB_LABEL[j.key] ?? j.key}</span>
                        <span className={`text-[11px] ${j.lastStatus === 'error' ? 'text-down' : 'text-muted'}`} title={j.lastError ?? ''}>
                          {j.lastStatus === 'error' ? '⚠️ ' : j.lastStatus === 'running' ? '⏳ ' : '✓ '}
                          {timeAgo(j.lastRunAt)}
                        </span>
                      </li>
                    ))
                  ) : (
                    <li className="text-xs text-muted">עוד לא רצו משימות.</li>
                  )}
                </ul>
              </div>
            </div>
          )}
        </Card>
        )}

        <Card title="חשבון">
          <button className="btn-ghost w-full" onClick={logout}>
            <Icon name="logout" className="h-4 w-4" /> התנתקות
          </button>
        </Card>
      </div>
    </div>
  );
}
