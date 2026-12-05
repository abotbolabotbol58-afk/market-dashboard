import { requireUser } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { runAllJobs } from '@/lib/jobs';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

// Called by the open app every few minutes; each job is throttled independently.
export const POST = route(async () => {
  await requireUser();
  return json(await runAllJobs(false));
});
