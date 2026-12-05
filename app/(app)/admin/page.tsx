'use client';
import { useState } from 'react';
import useSWR from 'swr';
import { Icon } from '@/components/Icon';
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader, Spinner } from '@/components/ui';
import { api, ApiError, errMsg, fmtDateTime, timeAgo, toast } from '@/lib/client';

interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  pushDevices: number;
  alerts: number;
  isOwner: boolean;
}

function randomPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = new Uint32Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => chars[n % chars.length]).join('');
}

/** Push message to all users' phones, e.g. to announce a new version. */
function BroadcastCard({ devices }: { devices: number }) {
  const [title, setTitle] = useState('🚀 עדכון חדש');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!body.trim()) return toast('כתוב הודעה', 'error');
    if (!confirm(`לשלוח את ההודעה לכל המשתמשים (${devices} מכשירים)?`)) return;
    setBusy(true);
    try {
      const r = await api<{ users: number; devices: number }>('/api/admin/broadcast', { method: 'POST', body: { title, body } });
      toast(`נשלח ל-${r.users} משתמשים (${r.devices} מכשירים)`, 'success');
      setBody('');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="📣 הודעה לכל המשתמשים">
      <div className="space-y-2">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="כותרת" />
        <textarea className="input min-h-[88px] py-2" value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} placeholder="מה חדש?" />
        <button className="btn-primary w-full" onClick={send} disabled={busy || !devices}>
          {busy ? <Spinner className="h-4 w-4" /> : <Icon name="bell" className="h-4 w-4" />} שלח התראה ({devices} מכשירים)
        </button>
        {!devices && <div className="text-[11px] text-muted">אף משתמש עוד לא הפעיל התראות.</div>}
      </div>
    </Card>
  );
}

export default function AdminPage() {
  const { data, error, mutate } = useSWR<{ users: AdminUser[]; registrationOpen: boolean }>('/api/admin/users');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  if (error instanceof ApiError && error.status === 403) return <EmptyState title="אין לך הרשאה לעמוד הזה" />;
  if (error) return <ErrorState error={error} onRetry={() => mutate()} />;
  if (!data) return <LoadingBlock rows={6} />;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/admin/users', { method: 'POST', body: { email, password, name: name || undefined } });
      setCreated({ email: email.trim().toLowerCase(), password });
      setEmail('');
      setPassword('');
      setName('');
      await mutate();
      toast('המשתמש נוצר', 'success');
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (u: AdminUser) => {
    if (!window.confirm(`להעיף את ${u.email}?\nהחשבון וכל הנתונים שלו יימחקו והוא ינותק מיד.`)) return;
    try {
      await api(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      await mutate();
      toast(`${u.email} הוסר`, 'success');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  const reset = async (u: AdminUser) => {
    const pw = window.prompt(`סיסמה חדשה ל-${u.email} (לפחות 8 תווים):`, randomPassword());
    if (!pw) return;
    try {
      await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { password: pw } });
      setCreated({ email: u.email, password: pw });
      toast('הסיסמה עודכנה והמשתמש נותק מכל המכשירים', 'success');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  const toggleRegistration = async () => {
    try {
      await api('/api/admin/settings', { method: 'PATCH', body: { registrationOpen: !data.registrationOpen } });
      await mutate();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('הועתק', 'success');
    } catch {
      toast('לא ניתן להעתיק אוטומטית - סמן והעתק ידנית', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="ניהול משתמשים" subtitle="גלוי רק לך" />
      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4">
          <Card title="משתמש חדש">
            <form onSubmit={create} className="space-y-3">
              <label className="block space-y-1">
                <span className="label">אימייל</span>
                <input className="input" type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" inputMode="email" />
              </label>
              <label className="block space-y-1">
                <span className="label">שם (לא חובה)</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
              </label>
              <label className="block space-y-1">
                <span className="label">סיסמה (לפחות 8 תווים)</span>
                <div className="flex gap-2">
                  <input className="input" dir="ltr" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                  <button type="button" className="btn-ghost shrink-0" onClick={() => setPassword(randomPassword())} title="צור סיסמה">
                    <Icon name="key" className="h-4 w-4" />
                  </button>
                </div>
              </label>
              <button className="btn-primary w-full" disabled={busy}>
                {busy ? <Spinner className="h-4 w-4" /> : <Icon name="plus" className="h-4 w-4" />} צור משתמש
              </button>
            </form>
            {created && (
              <div className="mt-3 rounded-xl border border-up/30 bg-up/10 p-3 text-sm">
                <div className="mb-2 font-medium">שלח ללקוח את פרטי הכניסה:</div>
                <div className="num rounded-lg bg-surface p-2 text-xs" dir="ltr">
                  {location.origin}
                  <br />
                  {created.email}
                  <br />
                  {created.password}
                </div>
                <div className="mt-2 flex gap-2">
                  <button className="btn-ghost flex-1" onClick={() => copy(`כניסה לדשבורד: ${location.origin}\nאימייל: ${created.email}\nסיסמה: ${created.password}`)}>
                    העתק
                  </button>
                  <button className="btn-ghost" onClick={() => setCreated(null)} aria-label="סגור">
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2 text-[11px] text-muted">הסיסמה לא תוצג שוב אחרי שתסגור.</div>
              </div>
            )}
          </Card>

          <Card title="הרשמה עצמית">
            <label className="flex min-h-[44px] items-center justify-between gap-3">
              <span>
                <span className="block text-sm font-medium">{data.registrationOpen ? 'פתוחה - כל מי שיש לו את הקישור יכול להירשם' : 'סגורה - רק משתמשים שאתה יוצר'}</span>
              </span>
              <button
                role="switch"
                aria-checked={data.registrationOpen}
                onClick={toggleRegistration}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${data.registrationOpen ? 'bg-up' : 'bg-border'}`}
              >
                <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${data.registrationOpen ? 'right-1' : 'right-6'}`} />
              </button>
            </label>
          </Card>

          <BroadcastCard devices={data.users.reduce((n, u) => n + u.pushDevices, 0)} />
        </div>

        <Card title={`משתמשים (${data.users.length})`} className="lg:col-span-2">
          <ul className="divide-y divide-border">
            {data.users.map((u) => (
              <li key={u.id} className="flex min-h-[60px] items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="num truncate text-sm font-medium" dir="ltr">
                      {u.email}
                    </span>
                    {u.isOwner && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent">מנהל</span>}
                  </div>
                  <div className="truncate text-[11px] text-muted">
                    {u.name ? `${u.name} · ` : ''}נוצר {fmtDateTime(u.createdAt)} · כניסה אחרונה {u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'אף פעם'}
                    {u.pushDevices ? ` · 🔔 ${u.pushDevices}` : ''}
                  </div>
                </div>
                {!u.isOwner && (
                  <div className="flex shrink-0">
                    <button className="btn-icon" onClick={() => reset(u)} aria-label="איפוס סיסמה" title="איפוס סיסמה">
                      <Icon name="key" className="h-4 w-4" />
                    </button>
                    <button className="btn-icon hover:text-down" onClick={() => remove(u)} aria-label="העף משתמש" title="העף משתמש">
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
