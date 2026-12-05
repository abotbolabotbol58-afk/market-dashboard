import 'server-only';
import crypto from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { fetchWithTimeout, mapLimit } from './cache';
import { db } from './db';
import { logger } from './logger';
import { finnhubEnabled, getCompanyNews, getGeneralNews } from './providers/finnhub';
import { analyzeSentiment, classifyImportance } from './sentiment';
import { INDEX_SYMBOLS, tickersToField } from './symbols';
import { extractTickers } from './tickers';

const log = logger('news');

const RSS_FEEDS = [
  { source: 'CNBC', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' },
  { source: 'CNBC Markets', url: 'https://www.cnbc.com/id/15839069/device/rss/rss.html' },
  { source: 'MarketWatch', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories' },
  { source: 'Investing.com', url: 'https://www.investing.com/rss/news_25.rss' },
];

interface RawArticle {
  url: string;
  headline: string;
  summary: string;
  source: string;
  provider: string;
  publishedAt: Date;
  tickers: string[];
}

const parser = new XMLParser({ ignoreAttributes: true, processEntities: true, htmlEntities: true });

function stripHtml(s: string) {
  return s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeUrl(u: string): string {
  try {
    const url = new URL(u.trim());
    url.hash = '';
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|mod$|cmpid|siteid|\.tsrc)/i.test(k)) url.searchParams.delete(k);
    return url.toString();
  } catch {
    return u.trim();
  }
}

function headlineHash(h: string) {
  return crypto.createHash('sha1').update(h.toLowerCase().replace(/[^a-z0-9֐-׿]+/g, '')).digest('hex');
}

async function fetchRss(url: string, source: string, provider: string, forTicker?: string): Promise<RawArticle[]> {
  const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'Mozilla/5.0 MarketDashboard/1.0', Accept: 'application/rss+xml, application/xml, text/xml' } }, 8000);
  if (!res.ok) throw new Error(`RSS ${source} HTTP ${res.status}`);
  const xml = parser.parse(await res.text());
  const raw = xml?.rss?.channel?.item ?? [];
  const items: Record<string, unknown>[] = Array.isArray(raw) ? raw : [raw];
  return items
    .map((it) => {
      const link = String(it.link ?? it.guid ?? '');
      const title = stripHtml(String(it.title ?? ''));
      const date = new Date(String(it.pubDate ?? ''));
      return {
        url: normalizeUrl(link),
        headline: title,
        summary: stripHtml(String(it.description ?? '')).slice(0, 600),
        source,
        provider,
        publishedAt: isNaN(date.getTime()) ? new Date() : date,
        tickers: forTicker ? [forTicker] : [],
      };
    })
    .filter((a) => a.url.startsWith('http') && a.headline.length > 5);
}

async function ingest(articles: RawArticle[], known: Set<string>): Promise<number> {
  const weekAgo = Date.now() - 7 * 86400_000;
  // Most fetched articles are already stored: drop them with ONE lookup instead of a failing insert each
  // (failed inserts were the app's biggest CPU cost on the free hosting plan).
  const seenUrl = new Set<string>();
  const seenHash = new Set<string>();
  const fresh = articles
    .filter((a) => a.publishedAt.getTime() >= weekAgo)
    .map((a) => ({ a, hash: headlineHash(a.headline) }))
    .filter(({ a, hash }) => {
      if (seenUrl.has(a.url) || seenHash.has(hash)) return false;
      seenUrl.add(a.url);
      seenHash.add(hash);
      return true;
    });
  if (!fresh.length) return 0;
  const existing = await db.newsArticle.findMany({
    where: { OR: [{ url: { in: fresh.map((f) => f.a.url) } }, { headlineHash: { in: fresh.map((f) => f.hash) } }] },
    select: { url: true, headlineHash: true },
  });
  const haveUrl = new Set(existing.map((e) => e.url));
  const haveHash = new Set(existing.map((e) => e.headlineHash));
  const rows = fresh
    .filter(({ a, hash }) => !haveUrl.has(a.url) && !haveHash.has(hash))
    .map(({ a, hash }) => {
      const text = `${a.headline}. ${a.summary}`;
      const s = analyzeSentiment(text);
      return {
        url: a.url,
        headlineHash: hash,
        headline: a.headline.slice(0, 500),
        summary: a.summary,
        source: a.source.slice(0, 80),
        provider: a.provider,
        publishedAt: a.publishedAt,
        tickers: tickersToField([...new Set([...a.tickers, ...extractTickers(text, known)])]),
        sentiment: s.score,
        sentimentLabel: s.label,
        sentimentConfidence: s.confidence,
        importance: classifyImportance(a.headline),
      };
    });
  if (!rows.length) return 0;
  try {
    return (await db.newsArticle.createMany({ data: rows, skipDuplicates: true })).count;
  } catch (e) {
    log.warn('insert failed', e);
    return 0;
  }
}

export async function refreshNews(symbols: string[]) {
  const watch = symbols.filter((s) => s !== 'VIX').slice(0, 15);
  const known = new Set<string>([...symbols, ...INDEX_SYMBOLS]);
  const errors: string[] = [];
  const batches: RawArticle[][] = [];

  const generalFeeds = await mapLimit(RSS_FEEDS, 4, (f) => fetchRss(f.url, f.source, 'rss').catch((e) => (errors.push(String(e.message ?? e)), [])));
  batches.push(...generalFeeds.filter((x): x is RawArticle[] => !!x));

  const perSymbol = await mapLimit(watch, 4, (sym) =>
    fetchRss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(sym)}&region=US&lang=en-US`, 'Yahoo Finance', 'yahoo', sym).catch(() => []),
  );
  batches.push(...perSymbol.filter((x): x is RawArticle[] => !!x));

  if (finnhubEnabled()) {
    const toRaw = (n: { url: string; headline: string; summary: string; source: string; datetime: number; related: string }, sym?: string): RawArticle => ({
      url: normalizeUrl(n.url),
      headline: n.headline,
      summary: (n.summary ?? '').slice(0, 600),
      source: n.source || 'Finnhub',
      provider: 'finnhub',
      publishedAt: new Date(n.datetime * 1000),
      tickers: [...(sym ? [sym] : []), ...String(n.related ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z.]{1,6}$/.test(s))],
    });
    try {
      batches.push((await getGeneralNews()).map((n) => toRaw(n)));
    } catch (e) {
      errors.push((e as Error).message);
    }
    const company = await mapLimit(watch.slice(0, 10), 3, async (sym) => (await getCompanyNews(sym)).slice(0, 20).map((n) => toRaw(n, sym)));
    batches.push(...company.filter((x): x is RawArticle[] => !!x));
  }

  const all = batches.flat().filter((a) => a.url && a.headline);
  const added = await ingest(all, known);
  return { fetched: all.length, added, errors: errors.slice(0, 5) };
}
