import { isCronAuthorized } from '@/lib/auth';
import { HttpError, json, route } from '@/lib/http';
import { runAllJobs } from '@/lib/jobs';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

// Israel time window in which the scheduler may wake the database (Mon–Fri, pre-market → after close).
// Outside it the call returns without touching the DB, so the free Neon compute quota lasts the month.
const WINDOW_START = 15 * 60; // 15:00
const WINDOW_END = 23 * 60 + 30; // 23:30

function inActiveWindow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  if (get('weekday') === 'Sat' || get('weekday') === 'Sun') return false;
  const mins = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
  return mins >= WINDOW_START && mins <= WINDOW_END;
}

// External scheduler entry point (e.g. cron-job.org every 5 minutes):
//   GET /api/cron   with header  Authorization: Bearer <APP_SECRET>
export const GET = route(async (req) => {
  if (!isCronAuthorized(req)) throw new HttpError(401, 'unauthorized');
  const force = new URL(req.url).searchParams.get('force') === '1';
  if (!force && !inActiveWindow()) return json({ skipped: 'outside market window' });
  return json(await runAllJobs(force));
});
