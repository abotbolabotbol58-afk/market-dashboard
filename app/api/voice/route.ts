import { getCurrentUser } from '@/lib/auth';
import { HttpError, route } from '@/lib/http';
import { buildVoiceSummary, userForVoiceToken } from '@/lib/voice';

export const dynamic = 'force-dynamic';

// Spoken market summary as plain text.
//   Siri Shortcut / CarPlay:  GET /api/voice?key=<personal token>   (created in Settings)
//   Car-mode page:            GET /api/voice                         (session cookie)
export const GET = route(async (req) => {
  const key = new URL(req.url).searchParams.get('key');
  const user = key ? await userForVoiceToken(key) : await getCurrentUser();
  if (!user) throw new HttpError(401, key ? 'הקישור לא תקף. צור קישור חדש בהגדרות.' : 'נדרשת התחברות');
  const text = await buildVoiceSummary(user.id);
  return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
});
