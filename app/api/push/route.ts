import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { pushEnabled, sendPushToUser } from '@/lib/push';
import { pushSubscribeSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  await requireUser();
  return json({ enabled: pushEnabled(), publicKey: pushEnabled() ? env.vapidPublic : null });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  if (!pushEnabled()) throw new HttpError(400, 'התראות Push לא הוגדרו בשרת (VAPID)');
  const sub = await parseBody(req, pushSubscribeSchema);
  await db.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    update: { userId: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    create: { userId: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
  });
  await db.user.update({ where: { id: user.id }, data: { notifyPush: true } });
  const sent = await sendPushToUser(user.id, { title: 'התראות הופעלו ✅', body: 'מעכשיו תקבל התראות מהדשבורד', url: '/alerts' });
  return json({ ok: true, sent });
});

export const DELETE = route(async (req) => {
  const user = await requireUser();
  const { endpoint } = await parseBody(req, z.object({ endpoint: z.string().max(1000) }));
  await db.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
  return json({ ok: true });
});
