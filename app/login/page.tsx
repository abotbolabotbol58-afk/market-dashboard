'use client';
import { useEffect, useState } from 'react';
import { api, errMsg } from '@/lib/client';
import { Spinner } from '@/components/ui';

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [status, setStatus] = useState<{ registrationOpen: boolean; firstUser: boolean } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ user: unknown; registrationOpen: boolean; firstUser: boolean }>('/api/auth/status')
      .then((s) => {
        if (s.user) window.location.href = '/';
        setStatus(s);
        if (s.firstUser) setMode('register');
      })
      .catch((e) => setError(errMsg(e)));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/api/auth/${mode}`, { method: 'POST', body: mode === 'register' ? { email, password, name } : { email, password } });
      window.location.href = '/';
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  };

  return (
    <main className="pt-safe pb-safe flex min-h-dvh items-center justify-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
          <div>
            <h1 className="text-lg font-bold">Market Dashboard</h1>
            <p className="text-xs text-muted">{mode === 'login' ? 'התחברות לחשבון' : status?.firstUser ? 'יצירת חשבון מנהל ראשון' : 'הרשמה'}</p>
          </div>
        </div>
        {mode === 'register' && (
          <label className="block space-y-1">
            <span className="label">שם (לא חובה)</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
        )}
        <label className="block space-y-1">
          <span className="label">אימייל</span>
          <input className="input" type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" />
        </label>
        <label className="block space-y-1">
          <span className="label">סיסמה (לפחות 8 תווים)</span>
          <input className="input" type="password" dir="ltr" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        {error && <div className="rounded-xl bg-down/10 p-3 text-sm text-down">{error}</div>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />}
          {mode === 'login' ? 'התחבר' : 'צור חשבון'}
        </button>
        {status?.registrationOpen && !status.firstUser && (
          <button type="button" className="w-full text-center text-xs text-accent" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'אין לך חשבון? הרשמה' : 'יש לך חשבון? התחברות'}
          </button>
        )}
      </form>
    </main>
  );
}
