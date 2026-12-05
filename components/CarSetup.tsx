'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, errMsg, toast } from '@/lib/client';
import { usePlatform } from '@/lib/platform';
import { speak, stopSpeaking } from '@/lib/speak';
import { Icon } from './Icon';
import { Card, Skeleton, Spinner } from './ui';

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent">{n}</span>
      <span className="min-w-0 pt-0.5 text-sm leading-relaxed">{children}</span>
    </li>
  );
}

/** "Listen now" button: reads the same spoken summary Siri uses, with the device's own voice. */
function ListenButton() {
  const [speaking, setSpeaking] = useState(false);
  const listen = async () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const res = await fetch('/api/voice', { cache: 'no-store' });
      if (!res.ok) throw new Error('לא הצלחתי לטעון את הסיכום');
      if (!speak(await res.text(), () => setSpeaking(false))) throw new Error('המכשיר לא תומך בהקראה');
    } catch (e) {
      setSpeaking(false);
      toast(errMsg(e), 'error');
    }
  };
  return (
    <button className="btn-ghost w-full" onClick={listen}>
      <Icon name={speaking ? 'stop' : 'speaker'} className="h-4 w-4" /> {speaking ? 'עצור' : 'שמע דוגמה עכשיו'}
    </button>
  );
}

/** Look at the car screen from the phone, without turning this phone into a "car screen". */
function CarPreviewButton() {
  return (
    <Link href="/car?preview=1" className="btn-ghost w-full">
      <Icon name="car" className="h-4 w-4" /> תצוגה מקדימה של מסך הרכב
    </Link>
  );
}

/** iPhone / iPad: personal link + Shortcuts steps for "Hey Siri, מה המצב בשוק" (works in CarPlay). */
function SiriSection({ voiceEnabled, onChange }: { voiceEnabled: boolean; onChange: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (voiceEnabled && !confirm('ליצור קישור חדש? הקישור הקודם יפסיק לעבוד, ותצטרך לעדכן אותו בקיצור הדרך.')) return;
    setBusy(true);
    try {
      const r = await api<{ url: string }>('/api/voice/token', { method: 'POST' });
      setUrl(r.url);
      onChange();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!confirm('לבטל את הקישור? סירי תפסיק להקריא את הסיכום עד שתיצור קישור חדש.')) return;
    await api('/api/voice/token', { method: 'DELETE' }).catch((e) => toast(errMsg(e), 'error'));
    setUrl(null);
    onChange();
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast('הקישור הועתק', 'success');
    } catch {
      toast('לא הצלחתי להעתיק. סמן את הקישור והעתק ידנית.', 'error');
    }
  };

  return (
    <div className="space-y-3 rounded-xl bg-surface2 p-3">
      <div>
        <div className="text-sm font-semibold">🗣️ &quot;היי סירי, מה המצב בשוק&quot;</div>
        <div className="text-[11px] text-muted">סירי מקריאה את המדדים והמניות שלך. עובד ב-CarPlay, באוזניות ובשעון.</div>
      </div>
      <ListenButton />

      {url ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-up/30 bg-up/5 p-3">
            <div className="mb-1 text-xs font-semibold text-up">✅ הקישור האישי שלך (מוצג פעם אחת בלבד)</div>
            <div className="num break-all rounded-lg bg-surface p-2 text-[11px]" dir="ltr">
              {url}
            </div>
            <button className="btn-primary mt-2 w-full" onClick={copy}>
              <Icon name="copy" className="h-4 w-4" /> העתק קישור
            </button>
          </div>
          <ol className="space-y-2.5">
            <Step n={1}>
              פתח באייפון את האפליקציה <b>קיצורים</b> (Shortcuts) ולחץ <b>+</b> למעלה.
            </Step>
            <Step n={2}>
              לחץ <b>הוסף פעולה</b>, חפש <b>URL</b> ובחר <b>קבל תוכן של URL</b> (Get Contents of URL). הדבק בה את הקישור שהעתקת.
            </Step>
            <Step n={3}>
              הוסף פעולה נוספת: חפש <b>הקרא</b> ובחר <b>הקרא טקסט</b> (Speak Text).
            </Step>
            <Step n={4}>
              למעלה, לחץ על שם הקיצור ← <b>שנה שם</b> ← כתוב: <b>מה המצב בשוק</b> ← סיום.
            </Step>
            <Step n={5}>
              זהו! ברכב פשוט תגיד: <b>&quot;היי סירי, מה המצב בשוק&quot;</b> 🚗
            </Step>
          </ol>
          <div className="text-[11px] text-muted">🔒 הקישור אישי. אל תשלח אותו לאחרים. אם הוא דלף, צור קישור חדש.</div>
        </div>
      ) : (
        <button className="btn-primary w-full" onClick={create} disabled={busy}>
          {busy ? <Spinner className="h-4 w-4" /> : voiceEnabled ? 'צור קישור חדש לסירי' : 'הפעל את סירי'}
        </button>
      )}
      {voiceEnabled && !url && (
        <button className="w-full text-center text-[11px] text-muted underline" onClick={revoke}>
          בטל את הקישור הקיים
        </button>
      )}
    </div>
  );
}

/** Android: car mode in the car screen via Fermata Auto, plus the read-aloud button for driving. */
function AndroidAutoSection({ host }: { host: string }) {
  return (
    <div className="space-y-3 rounded-xl bg-surface2 p-3">
      <div>
        <div className="text-sm font-semibold">📱 מסך רכב ב-Android Auto</div>
        <div className="text-[11px] text-muted">
          על מסך הרכב יופיעו אותיות גדולות, מחירים חיים וכפתור 🔊 הקרא. בטלפון עצמו הדשבורד נשאר רגיל, ומצב הרכב נפתח רק ברכב.
        </div>
      </div>
      <CarPreviewButton />
      <ListenButton />
      <div className="label pt-1">כדי שזה יופיע על מסך הרכב:</div>
      <ol className="space-y-2.5">
        <Step n={1}>
          ב-Google חפש <b>Fermata Auto GitHub</b> ← דף <b>Releases</b> ← הורד את הקובץ שנגמר ב-<b>auto.apk</b> ← פתח ← אשר התקנה. (חינם, קוד פתוח. Google לא מאשרת אותו בחנות.)
        </Step>
        <Step n={2}>
          בטלפון: <b>הגדרות</b> ← חפש <b>Android Auto</b> ← גלול למטה ולחץ <b>10 פעמים</b> על <b>גרסה</b> ← אישור.
        </Step>
        <Step n={3}>
          למעלה <b>⋮</b> ← <b>הגדרות מפתח</b> ← סמן ✓ <b>מקורות לא ידועים</b>.
        </Step>
        <Step n={4}>
          ברכב: פתח <b>Fermata</b> ← <b>דפדפן</b> ← כתוב: <span className="num font-semibold" dir="ltr">{host}/car</span>
        </Step>
        <Step n={5}>זהו! מעכשיו, בכל פעם שתפתח את הדשבורד במסך הרכב, הוא ייפתח ישר במצב רכב. 🚗</Step>
      </ol>
      <div className="text-[11px] text-warn">⚠️ במסך מסתכלים רק כשהרכב עומד. בנסיעה, לחץ על 🔊 הקרא.</div>
    </div>
  );
}

/** Settings card for the car. Shows only what fits the device: Siri on iPhone/iPad, Android Auto on Android, both on a computer. */
export function CarSetup({ voiceEnabled, onChange }: { voiceEnabled: boolean; onChange: () => void }) {
  const platform = usePlatform();
  const host = typeof window !== 'undefined' ? window.location.host : '';

  if (!platform) {
    return (
      <Card title="🚗 רכב" className="lg:col-span-2">
        <Skeleton className="h-40 w-full" />
      </Card>
    );
  }

  if (platform === 'ios') {
    return (
      <Card title="🚗 רכב: CarPlay וסירי" className="lg:col-span-2">
        <SiriSection voiceEnabled={voiceEnabled} onChange={onChange} />
      </Card>
    );
  }

  if (platform === 'android') {
    return (
      <Card title="🚗 רכב: Android Auto" className="lg:col-span-2">
        <AndroidAutoSection host={host} />
      </Card>
    );
  }

  return (
    <Card title="🚗 רכב: CarPlay ו-Android Auto" className="lg:col-span-2">
      <div className="mb-3 rounded-xl bg-accent/10 p-3 text-xs text-accent">💡 את ההגדרה לרכב עושים מהטלפון. פתח את ההגדרות באייפון או באנדרואיד, ותראה שם רק את מה שמתאים לטלפון שלך.</div>
      <div className="grid gap-4 md:grid-cols-2">
        <SiriSection voiceEnabled={voiceEnabled} onChange={onChange} />
        <AndroidAutoSection host={host} />
      </div>
    </Card>
  );
}
