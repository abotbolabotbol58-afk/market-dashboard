import { requireUser } from '@/lib/auth';
import { json, route } from '@/lib/http';
import { searchSymbols } from '@/lib/providers/yahoo';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  const q = new URL(req.url).searchParams.get('q') ?? '';
  if (q.trim().length < 1) return json({ results: [] });
  return json({ results: await searchSymbols(q) });
});
