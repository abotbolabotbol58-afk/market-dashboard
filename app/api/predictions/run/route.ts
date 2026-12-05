import { requireUser } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { trackedSymbols } from '@/lib/jobs';
import { runThrottled } from '@/lib/jobstate';
import { createPredictions, resolveOutcomes } from '@/lib/predict';

export const maxDuration = 60;

export const POST = route(async () => {
  await requireUser();
  const symbols = await trackedSymbols();
  const outcomes = await runThrottled('outcomes', 60_000, () => resolveOutcomes(), false);
  const predictions = await runThrottled('predictions', 60_000, () => createPredictions(symbols), false);
  return json({ outcomes, predictions });
});
