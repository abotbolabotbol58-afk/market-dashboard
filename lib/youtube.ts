import 'server-only';
import { XMLParser } from 'fast-xml-parser';
import type { YouTubeSource } from '@prisma/client';
import { fetchWithTimeout } from './cache';
import { db } from './db';
import { env } from './env';
import { logger } from './logger';

const log = logger('youtube');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function parseVideoId(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12) || null;
    if (host === 'youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(live|shorts|embed)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[2];
    }
  } catch {
    /* not a URL */
  }
  return null;
}

interface LatestVideo {
  videoId: string;
  title: string;
  publishedAt: string;
}

async function channelFeed(channelId: string): Promise<LatestVideo[]> {
  const res = await fetchWithTimeout(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) return [];
  const xml = new XMLParser({ ignoreAttributes: true }).parse(await res.text());
  const raw = xml?.feed?.entry ?? [];
  const entries: Record<string, unknown>[] = Array.isArray(raw) ? raw : [raw];
  return entries.slice(0, 8).map((e) => ({
    videoId: String(e['yt:videoId'] ?? ''),
    title: String(e.title ?? ''),
    publishedAt: String(e.published ?? ''),
  })).filter((v) => v.videoId);
}

export async function refreshYouTubeSource(src: YouTubeSource) {
  const data: Partial<YouTubeSource> = { lastCheckedAt: new Date() };
  const watchUrl = `https://www.youtube.com/watch?v=${src.videoId}`;

  const o = await fetchWithTimeout(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`, { headers: { 'User-Agent': UA } });
  if (o.ok) {
    const j = (await o.json()) as { title?: string; author_name?: string; author_url?: string; thumbnail_url?: string };
    data.title = j.title ?? src.title;
    data.channel = j.author_name ?? src.channel;
    data.channelUrl = j.author_url ?? src.channelUrl;
    data.thumbnail = j.thumbnail_url ?? `https://i.ytimg.com/vi/${src.videoId}/hqdefault.jpg`;
  } else if (o.status === 401 || o.status === 403 || o.status === 404) {
    data.liveStatus = 'unavailable';
  }

  if (env.youtubeKey) {
    const r = await fetchWithTimeout(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${src.videoId}&key=${env.youtubeKey}`,
    );
    if (r.ok) {
      const j = (await r.json()) as { items?: { snippet?: { publishedAt?: string; channelId?: string; channelTitle?: string; title?: string; liveBroadcastContent?: string } }[] };
      const sn = j.items?.[0]?.snippet;
      if (sn) {
        data.publishedAt = sn.publishedAt ? new Date(sn.publishedAt) : null;
        data.channelId = sn.channelId ?? src.channelId;
        data.channel = sn.channelTitle ?? data.channel;
        data.title = sn.title ?? data.title;
        data.liveStatus = sn.liveBroadcastContent === 'live' ? 'live' : sn.liveBroadcastContent === 'upcoming' ? 'upcoming' : 'none';
      }
    } else log.warn(`YouTube API HTTP ${r.status}`);
  } else {
    // Without an API key, read public metadata from the watch page (best effort).
    try {
      const page = await fetchWithTimeout(watchUrl, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } }, 10000);
      if (page.ok) {
        const html = await page.text();
        const ch = html.match(/"channelId":"(UC[A-Za-z0-9_-]{22})"/);
        if (ch) data.channelId = ch[1];
        const pub = html.match(/"(?:publishDate|uploadDate)":"([^"]+)"/) ?? html.match(/itemprop="datePublished" content="([^"]+)"/);
        if (pub && !isNaN(Date.parse(pub[1]))) data.publishedAt = new Date(pub[1]);
        if (/"isLiveNow":true/.test(html)) data.liveStatus = 'live';
        else if (/"isUpcoming":true/.test(html)) data.liveStatus = 'upcoming';
        else if (data.liveStatus !== 'unavailable') data.liveStatus = 'none';
      }
    } catch (e) {
      log.warn('watch page fetch failed', e);
    }
  }

  const channelId = data.channelId ?? src.channelId;
  if (channelId) {
    const latest = await channelFeed(channelId).catch(() => []);
    if (latest.length) data.latestVideos = JSON.stringify(latest);
  }
  return db.youTubeSource.update({ where: { id: src.id }, data });
}

export async function refreshAllYouTube() {
  const sources = await db.youTubeSource.findMany();
  let ok = 0;
  for (const s of sources) {
    try {
      await refreshYouTubeSource(s);
      ok++;
    } catch (e) {
      log.warn(`refresh ${s.videoId} failed`, e);
    }
  }
  return { sources: sources.length, ok };
}
