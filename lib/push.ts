import 'server-only';
import webpush from 'web-push';
import { db } from './db';
import { env } from './env';
import { logger } from './logger';

const log = logger('push');
let configured = false;

export const pushEnabled = () => env.vapidPublic.length > 0 && env.vapidPrivate.length > 0;

function setup() {
  if (configured || !pushEnabled()) return;
  webpush.setVapidDetails(env.vapidSubject, env.vapidPublic, env.vapidPrivate);
  configured = true;
}

export async function sendPushToUser(userId: string, payload: { title: string; body: string; url?: string; tag?: string }) {
  if (!pushEnabled()) return 0;
  setup();
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
      else log.warn('push failed', e);
    }
  }
  return sent;
}
