'use client';
import { useEffect, useState } from 'react';
import type { ToastKind } from '@/lib/client';

interface T {
  id: number;
  message: string;
  kind: ToastKind;
}

const KIND: Record<ToastKind, string> = {
  info: 'border-border',
  success: 'border-up/50',
  error: 'border-down/60',
  alert: 'border-warn/60',
};

export function Toasts() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    let n = 0;
    const onToast = (e: Event) => {
      const { message, kind } = (e as CustomEvent<{ message: string; kind: ToastKind }>).detail;
      const id = ++n;
      setItems((list) => [...list.slice(-3), { id, message, kind }]);
      setTimeout(() => setItems((list) => list.filter((x) => x.id !== id)), kind === 'alert' ? 9000 : 4500);
    };
    window.addEventListener('md-toast', onToast);
    return () => window.removeEventListener('md-toast', onToast);
  }, []);
  if (!items.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+64px)] z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`pointer-events-auto w-full max-w-md rounded-2xl border bg-surface px-4 py-3 text-sm shadow-xl ${KIND[t.kind]}`} onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))}>
          {t.kind === 'alert' && <span className="me-1">🔔</span>}
          {t.message}
        </div>
      ))}
    </div>
  );
}
