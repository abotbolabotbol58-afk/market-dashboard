import { requireUser } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { trackedSymbols } from '@/lib/jobs';
import { runThrottled } from '@/lib/jobstate';
import { refreshNews } from '@/lib/news';

export const maxDuration = 60;

export const POST = route(async () => {
  await requireUser();
  const symbols = await trackedSymbols();
  const r = await runThrottled('news', 60_000, () => refreshNews(symbols));
  return json(r.ran ? r : { ran: false, message: 'רוענן לפני פחות מדקה' });
});
