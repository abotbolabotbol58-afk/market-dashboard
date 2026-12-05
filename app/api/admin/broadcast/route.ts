import { z } from 'zod';
import { isCronAuthorized } from '@/lib/auth';
import { db } from '@/lib/db';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { pushEnabled, sendPushToUser } from '@/lib/push';
import { requireOwner } from '@/lib/users';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const schema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(300),
  url: z.string().startsWith('/').max(200).optional(),
});

// Push message to every user's devices (e.g. "new version"). Owner only, or the APP_SECRET for automation.
export const POST = route(async (req) => {
  if (!isCronAuthorized(req)) await requireOwner();
  if (!pushEnabled()) throw new HttpError(400, 'התראות Push לא הוגדרו בשרת');
  const msg = await parseBody(req, schema);
  const users = await db.user.findMany({ where: { pushSubscriptions: { some: {} } }, select: { id: true } });
  let devices = 0;
  for (const u of users) devices += await sendPushToUser(u.id, { title: msg.title, body: msg.body, url: msg.url ?? '/', tag: 'broadcast' });
  return json({ users: users.length, devices });
});
