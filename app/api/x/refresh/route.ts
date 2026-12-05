import { requireUser } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { trackedSymbols } from '@/lib/jobs';
import { runThrottled } from '@/lib/jobstate';
import { refreshMirrors } from '@/lib/mirrors';
import { refreshX, xEnabled } from '@/lib/x';

export const maxDuration = 60;

export const POST = route(async () => {
  await requireUser();
  const symbols = await trackedSymbols();
  // Free sources (Bluesky / Telegram): at most once a minute.
  const mirrors = await runThrottled('mirrors', 60_000, () => refreshMirrors(symbols));
  // Each X request costs money: manual refresh is throttled to once per 2 minutes.
  const x = xEnabled() ? await runThrottled('x', 2 * 60_000, () => refreshX(symbols)) : { ran: false };
  const added = ((mirrors.result as { added?: number } | undefined)?.added ?? 0) + ((x.result as { added?: number } | undefined)?.added ?? 0);
  const ran = mirrors.ran || x.ran;
  return json({ ran, added, message: ran ? undefined : 'רוענן לפני פחות מדקה' });
});
