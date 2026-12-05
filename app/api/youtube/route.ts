import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { ensureDefaults } from '@/lib/defaults';
import { HttpError, json, parseBody, route } from '@/lib/http';
import { requireManager } from '@/lib/users';
import { youtubeAddSchema } from '@/lib/validation';
import { parseVideoId, refreshYouTubeSource } from '@/lib/youtube';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser();
  await ensureDefaults();
  let sources = await db.youTubeSource.findMany({ orderBy: { createdAt: 'asc' } });
  // First view (or explicit ?refresh=1): fetch metadata for sources never checked.
  const refresh = new URL(req.url).searchParams.get('refresh') === '1';
  const stale = sources.filter((s) => refresh || !s.lastCheckedAt);
  if (stale.length) {
    await Promise.all(stale.map((s) => refreshYouTubeSource(s).catch(() => null)));
    sources = await db.youTubeSource.findMany({ orderBy: { createdAt: 'asc' } });
  }
  return json({ sources });
});

// Sources are shared by all users, so only a manager may change them.
export const POST = route(async (req) => {
  await requireManager();
  const { url } = await parseBody(req, youtubeAddSchema);
  const videoId = parseVideoId(url);
  if (!videoId) throw new HttpError(400, 'קישור YouTube לא תקין');
  const existing = await db.youTubeSource.findUnique({ where: { videoId } });
  if (existing) throw new HttpError(409, 'הסרטון כבר במעקב');
  const src = await db.youTubeSource.create({ data: { videoId, url: `https://www.youtube.com/watch?v=${videoId}` } });
  const refreshed = await refreshYouTubeSource(src).catch(() => src);
  return json({ source: refreshed }, { status: 201 });
});
