'use client';
import Link from 'next/link';
import { useState } from 'react';
import { fmtDateTime, fmtNum, REGIME_LABEL, timeAgo } from '@/lib/client';
import type { MarketRegimeResult } from '@/lib/types';
import { Icon } from './Icon';
import { ImportanceBadge, SentimentBadge, TickerChips } from './ui';

export interface NewsDTO {
  id: string;
  url: string;
  headline: string;
  summary: string;
  source: string;
  publishedAt: string;
  tickers: string;
  sentiment: number;
  sentimentLabel: string;
  importance: string;
}

export interface PostDTO {
  id: string;
  username: string;
  source?: string;
  text: string;
  createdAt: string;
  tickers: string;
  sentiment: number;
  sentimentLabel: string;
  sentimentConfidence: number;
  importance: string;
  url: string;
  likes: number;
  reposts: number;
}

export interface YouTubeDTO {
  id: string;
  videoId: string;
  url: string;
  title: string;
  channel: string;
  channelUrl: string;
  channelId: string | null;
  thumbnail: string;
  publishedAt: string | null;
  liveStatus: string;
  latestVideos: string;
  lastCheckedAt: string | null;
}

export function NewsItem({ n }: { n: NewsDTO }) {
  return (
    <article className="border-b border-border py-3 last:border-0">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span className="font-medium">{n.source}</span>
        <span title={fmtDateTime(n.publishedAt)}>{timeAgo(n.publishedAt)}</span>
        <ImportanceBadge level={n.importance} />
        <SentimentBadge label={n.sentimentLabel} />
      </div>
      <a href={n.url} target="_blank" rel="noopener noreferrer" className="block text-sm font-medium leading-snug hover:text-accent" dir="auto">
        {n.headline}
        <Icon name="external" className="ms-1 inline h-3 w-3 text-muted" />
      </a>
      {n.summary && <p className="mt-1 line-clamp-2 text-xs text-muted" dir="auto">{n.summary}</p>}
      <div className="mt-2">
        <TickerChips field={n.tickers} />
      </div>
    </article>
  );
}

const SOURCES: Record<string, { label: string; cls: string }> = {
  bluesky: { label: 'Bluesky', cls: 'bg-[#1185fe]/15 text-[#1185fe]' },
  telegram: { label: 'Telegram', cls: 'bg-[#29a9eb]/15 text-[#29a9eb]' },
};

export function SourceBadge({ source }: { source: string }) {
  const s = SOURCES[source];
  if (!s) return null;
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${s.cls}`}>{s.label}</span>;
}

export function PostItem({ p }: { p: PostDTO }) {
  return (
    <article className="border-b border-border py-3 last:border-0">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <a href={`https://x.com/${p.username}`} target="_blank" rel="noopener noreferrer" className="num font-semibold text-fg hover:underline">
          @{p.username}
        </a>
        <span title={fmtDateTime(p.createdAt)}>{timeAgo(p.createdAt)}</span>
        {p.source && p.source !== 'x' && <SourceBadge source={p.source} />}
        <ImportanceBadge level={p.importance} />
        <SentimentBadge label={p.sentimentLabel} score={p.sentiment} />
      </div>
      <p className="whitespace-pre-line break-words text-sm leading-relaxed" dir="auto">
        {p.text}
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <TickerChips field={p.tickers} />
        <a href={p.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[11px] text-accent">
          לפוסט המקורי <Icon name="external" className="h-3 w-3" />
        </a>
      </div>
    </article>
  );
}

const REGIME_CLS: Record<string, string> = { risk_on: 'text-up', neutral: 'text-warn', risk_off: 'text-down' };
const VIX_LABEL: Record<string, string> = { low: 'נמוכה', normal: 'רגילה', elevated: 'גבוהה', high: 'גבוהה מאוד', unknown: '—' };

export function RegimeCard({ r, detailed = false }: { r: MarketRegimeResult; detailed?: boolean }) {
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="label">מצב שוק</div>
          <div className={`text-2xl font-bold ${REGIME_CLS[r.regime]}`}>{REGIME_LABEL[r.regime]}</div>
        </div>
        <div className="text-end">
          <div className="label">ציון / עוצמה</div>
          <div className="num text-lg font-semibold">
            {r.score}/100 · {r.strength}%
          </div>
        </div>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-gradient-to-l from-up via-warn to-down" dir="rtl">
        <div className="relative h-full" style={{ width: `${100 - r.score}%` }}>
          <span className="absolute -top-0.5 left-0 h-3 w-1 rounded bg-fg" />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-surface2 p-2">
          <div className="label">Breadth</div>
          <div className="num text-sm font-semibold">{r.breadth}</div>
        </div>
        <div className="rounded-xl bg-surface2 p-2">
          <div className="label">תנודתיות</div>
          <div className="text-sm font-semibold">{VIX_LABEL[r.vixState]}</div>
        </div>
        <div className="rounded-xl bg-surface2 p-2">
          <div className="label">מומנטום 20D</div>
          <div className="num text-sm font-semibold">{r.momentum != null ? `${fmtNum(r.momentum)}%` : '—'}</div>
        </div>
      </div>
      {detailed && (
        <ul className="mt-4 space-y-1.5">
          {r.factors.map((f) => (
            <li key={f.label} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate text-muted">{f.label}</span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="num text-xs">{f.value}</span>
                <span className={`num w-10 text-end text-xs font-semibold ${f.effect > 0 ? 'text-up' : f.effect < 0 ? 'text-down' : 'text-muted'}`}>
                  {f.effect > 0 ? '+' : ''}
                  {f.effect}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!detailed && (
        <Link href="/markets" className="mt-3 inline-block text-[11px] text-accent">
          לפירוט ←
        </Link>
      )}
    </div>
  );
}

const LIVE: Record<string, { label: string; cls: string }> = {
  live: { label: '🔴 שידור חי', cls: 'bg-down text-white' },
  upcoming: { label: 'שידור מתוכנן', cls: 'bg-warn/20 text-warn' },
  none: { label: 'וידאו', cls: 'bg-surface2 text-muted' },
  unavailable: { label: 'לא זמין', cls: 'bg-surface2 text-muted' },
  unknown: { label: '—', cls: 'bg-surface2 text-muted' },
};

function YouTubePlayer({ s }: { s: YouTubeDTO }) {
  const [playing, setPlaying] = useState(false);
  const thumb = s.thumbnail || `https://i.ytimg.com/vi/${s.videoId}/hqdefault.jpg`;
  return (
    <div className="relative w-full overflow-hidden rounded-xl bg-black" style={{ aspectRatio: '16 / 9' }}>
      {playing ? (
        <iframe
          className="absolute inset-0 h-full w-full"
          // YouTube rejects embeds without a referrer (error 153), so send origin explicitly.
          src={`https://www.youtube.com/embed/${s.videoId}?autoplay=1&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`}
          title={s.title || 'YouTube'}
          referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} className="group absolute inset-0 h-full w-full" aria-label={`נגן: ${s.title || 'YouTube'}`}>
          <img src={thumb} alt="" className="h-full w-full object-cover opacity-90 transition group-hover:opacity-100" loading="lazy" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-14 w-20 items-center justify-center rounded-2xl bg-[#ff0033] text-white shadow-lg transition group-hover:scale-105">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

export function YouTubeCard({ s, embed = true }: { s: YouTubeDTO; embed?: boolean }) {
  const live = LIVE[s.liveStatus] ?? LIVE.unknown;
  return (
    <div className="min-w-0">
      {embed && <YouTubePlayer s={s} />}
      <div className="mt-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 text-sm font-medium hover:text-accent" dir="auto">
            {s.title || s.videoId}
          </a>
          <div className="mt-0.5 text-xs text-muted">
            {s.channelUrl ? (
              <a href={s.channelUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {s.channel}
              </a>
            ) : (
              s.channel
            )}
            {s.publishedAt && <> · {fmtDateTime(s.publishedAt)}</>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${live.cls}`}>{live.label}</span>
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[11px] text-accent">
            פתח ב-YouTube <Icon name="external" className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
