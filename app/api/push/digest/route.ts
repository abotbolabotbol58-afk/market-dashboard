import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { buildDigest } from '@/lib/digest';
import { HttpError, json, route } from '@/lib/http';
import { pushEnabled, sendPushToUser } from '@/lib/push';

export const dynamic = 'force-dynamic';

// Sends the stock summary right now (manual test of the scheduled digest).
export const POST = route(async () => {
  const user = await requireUser();
  if (!pushEnabled()) throw new HttpError(400, 'התראות Push לא הוגדרו בשרת');
  if (!(await db.pushSubscription.count({ where: { userId: user.id } }))) throw new HttpError(400, 'אין מכשיר רשום. לחץ קודם "הפעל" ב-Push Notifications');
  const d = await buildDigest(user.id, 'עדכון לבדיקה');
  const sent = await sendPushToUser(user.id, { ...d, url: '/watchlists', tag: 'digest-test' });
  if (!sent) throw new HttpError(502, 'השליחה נכשלה. נסה לכבות ולהפעיל מחדש את ההתראות');
  return json({ sent, preview: d });
});
