import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, route } from '@/lib/http';
import { pushEnabled, sendPushToUser } from '@/lib/push';

export const dynamic = 'force-dynamic';

// Sends a test notification to every device the current user subscribed.
export const POST = route(async () => {
  const user = await requireUser();
  if (!pushEnabled()) throw new HttpError(400, 'התראות Push לא הוגדרו בשרת');
  const devices = await db.pushSubscription.count({ where: { userId: user.id } });
  if (!devices) throw new HttpError(400, 'אין מכשיר רשום. לחץ קודם "הפעל" ב-Push Notifications');
  const sent = await sendPushToUser(user.id, { title: 'התראת בדיקה 🔔', body: 'אם אתה רואה את זה - ההתראות עובדות!', url: '/alerts', tag: 'test' });
  if (!sent) throw new HttpError(502, 'השליחה נכשלה. נסה לכבות ולהפעיל מחדש את ההתראות');
  return json({ sent });
});
