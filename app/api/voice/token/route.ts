import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { json, route } from '@/lib/http';
import { rotateVoiceToken } from '@/lib/voice';

export const dynamic = 'force-dynamic';

// Creates a new personal Siri link (the old one stops working). The full URL is shown only once.
export const POST = route(async (req) => {
  const user = await requireUser();
  const token = await rotateVoiceToken(user.id);
  // Build the link from the host the user is on (req.url can be an internal address behind proxies / in dev).
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? new URL(req.url).host;
  const proto = req.headers.get('x-forwarded-proto') ?? new URL(req.url).protocol.replace(':', '');
  return json({ url: `${proto}://${host}/api/voice?key=${token}` });
});

// Turns the Siri link off.
export const DELETE = route(async () => {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { voiceTokenHash: null } });
  return json({ ok: true });
});
