import path from 'node:path';
import { decodeEntities, feedTag, feedText } from '../ai/prompt.js';
import { badAnswer, httpFailure, networkFailure, ServiceError } from '../errors.js';

export const APOD_URL = 'https://api.nasa.gov/planetary/apod';
/**
 * The feed of the APOD site (science.nasa.gov/apod since late 2026): the last 30 days, with the same
 * fields as the API, no key and no limit. The API's own service has been failing since the move.
 */
export const APOD_FEED_URL = 'https://science.nasa.gov/feed/apod-basic/';
/** Longest side asked of NASA's image service: enough for any panel, and a picture of a few MB at most. */
export const MAX_SIDE = 3200;
/** NASA's shared key: works without signing up, with a low limit per address (a handful of calls an hour). */
export const DEMO_KEY = 'DEMO_KEY';
const NAME = 'NASA APOD';

/** One day of the Astronomy Picture of the Day, as the API gives it. */
export interface ApodEntry {
  /** The day, YYYY-MM-DD (in US Eastern time, where APOD is made). */
  date: string;
  title: string;
  explanation: string;
  copyright?: string;
  /** `image`, `video` or `other`: only pictures are shown. */
  media_type: string;
  url?: string;
  hdurl?: string;
}

/** Which days to ask for: the ones from `startDate` up to today, or `count` days at random from the archive. */
export type ApodQuery = { startDate: string } | { count: number };

async function get(url: string, timeout: number): Promise<Response> {
  try {
    return await fetch(url, { headers: { 'user-agent': 'eink-hub' }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  } catch (err) {
    const e = err as Error;
    throw new ServiceError('apod', `${NAME}: ${e.name === 'TimeoutError' ? 'no answer in time' : ((e.cause as Error | undefined)?.message ?? e.message)}`, networkFailure(NAME, err));
  }
}

/** Some days of the picture of the day, oldest first. */
export async function fetchApod(apiKey: string, q: ApodQuery): Promise<ApodEntry[]> {
  const params = new URLSearchParams({ api_key: apiKey || DEMO_KEY, thumbs: 'false' });
  if ('count' in q) params.set('count', String(q.count));
  else params.set('start_date', q.startDate);
  const res = await get(`${APOD_URL}?${params}`, 20_000);
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    const t = res.status === 429 ? { key: 'apod_rate_limited' as const } : httpFailure(NAME, res.status);
    throw new ServiceError('apod', `${NAME} answered ${res.status}${body ? `: ${body}` : ''}`, t);
  }
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ServiceError('apod', `${NAME} returned something that is not JSON`, badAnswer(NAME));
  }
  const list = Array.isArray(data) ? data : [data];
  if (!list.every((e) => e && typeof e === 'object' && typeof (e as ApodEntry).date === 'string')) {
    throw new ServiceError('apod', `${NAME} returned something that is not a list of days`, badAnswer(NAME));
  }
  return (list as ApodEntry[]).slice().sort((a, b) => a.date.localeCompare(b.date));
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** The day of a feed item: from its address (`apod-2026-december-9-…`), else from its date (05:05 UTC, still the same day). */
function feedDate(link: string, pubDate: string): string {
  const m = /apod-(\d{4})-([a-z]+)-(\d{1,2})\b/i.exec(link);
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  if (m && month >= 0) return `${m[1]}-${String(month + 1).padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const t = Date.parse(pubDate);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
}

/**
 * The feed has no media type: on a video day its picture is a still of the video. Such a day says so
 * in its description for the blind ("A video of…") or in its explanation ("Today's video…").
 */
const isVideoDay = (alt: string, explanation: string) =>
  /^\s*an? (?:\w+ )?video\b/i.test(alt) || /\b(?:today['’]s|this|the featured|featured) (?:\w+ )?video\b/i.test(explanation);

/**
 * Plain text of an HTML field: line breaks and paragraphs become spaces, inline markup (the many
 * links of an explanation) goes without leaving a space before the punctuation that follows it.
 */
function htmlText(s: string): string {
  return decodeEntities(
    decodeEntities(s)
      .replace(/<(?:br|\/?p|\/?div)\b[^>]*>/gi, ' ')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/** The explanation without its "Explanation:" heading and the "Tomorrow's picture:" teaser at the end. */
const cleanExplanation = (s: string) =>
  s
    .replace(/^\s*Explanation:\s*/i, '')
    .replace(/\s*Tomorrow(?:['’]s picture)?:.*$/i, '')
    .trim();

/** Days of the APOD site's feed, as API days, oldest first. */
export function parseApodFeed(xml: string): ApodEntry[] {
  const out: ApodEntry[] = [];
  for (const [, b] of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const link = feedText(feedTag(b, 'link'));
    const date = feedDate(link, feedText(feedTag(b, 'pubDate')));
    const hdurl = decodeEntities(feedText(feedTag(b, 'apod:hdurl')));
    if (!date || !hdurl) continue;
    const explanation = cleanExplanation(htmlText(feedTag(b, 'apod:explanation') || feedTag(b, 'description')));
    out.push({
      date,
      title: feedText(feedTag(b, 'title')),
      explanation,
      copyright: htmlText(feedTag(b, 'apod:copyright')) || undefined,
      media_type: isVideoDay(feedText(feedTag(b, 'apod:alt')), explanation) ? 'video' : 'image',
      hdurl,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The last 30 days, from the APOD site's feed, oldest first. */
export async function fetchApodFeed(): Promise<ApodEntry[]> {
  const res = await get(APOD_FEED_URL, 30_000);
  if (!res.ok) throw new ServiceError('apod', `${NAME} feed answered ${res.status}`, httpFailure(NAME, res.status));
  const days = parseApodFeed(await res.text());
  if (!days.length) throw new ServiceError('apod', `${NAME} feed has no days`, badAnswer(NAME));
  return days;
}

/**
 * The address to download, no larger than `max`: NASA's image service (assets.science.nasa.gov/
 * dynamicimage) gives the original size in `w` and `h` and scales to the size asked (some originals
 * are tens of thousands of pixels wide). Other addresses are left as they are.
 */
export function sizedUrl(url: string, max = MAX_SIDE): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (!u.pathname.startsWith('/dynamicimage/')) return url;
  const w = Number(u.searchParams.get('w'));
  const h = Number(u.searchParams.get('h'));
  if (!(w > 0 && h > 0) || Math.max(w, h) <= max) return url;
  const scale = max / Math.max(w, h);
  u.searchParams.set('w', String(Math.round(w * scale)));
  u.searchParams.set('h', String(Math.round(h * scale)));
  u.searchParams.set('fit', 'clip');
  return u.toString();
}

/** Whether a day is a picture the hub can show (not a video or an interactive page). */
export const isPicture = (e: ApodEntry) => e.media_type === 'image' && !!(e.hdurl || e.url);

/** The extension of the picture's file, from its address (`.jpg` when it says none). */
export function pictureExt(e: ApodEntry): string {
  try {
    const ext = path.extname(new URL(e.hdurl || e.url || '').pathname).toLowerCase();
    return /^\.(jpe?g|png|gif|webp|tiff?)$/.test(ext) ? ext : '.jpg';
  } catch {
    return '.jpg';
  }
}

/** The picture of a day: the large one (`hdurl`) when there is one, else the normal one. */
export async function downloadPicture(e: ApodEntry): Promise<Buffer> {
  const urls = [...new Set([e.hdurl, e.url].filter((u): u is string => !!u).map((u) => sizedUrl(u)))];
  let last: unknown;
  for (const url of urls) {
    try {
      const res = await get(url, 60_000);
      if (!res.ok) throw new ServiceError('apod', `${NAME}: the picture of ${e.date} answered ${res.status}`, httpFailure(NAME, res.status));
      if (!(res.headers.get('content-type') ?? 'image/').startsWith('image/')) {
        throw new ServiceError('apod', `${NAME}: the picture of ${e.date} is not an image`, badAnswer(NAME));
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      last = err;
    }
  }
  throw last ?? new ServiceError('apod', `${NAME}: the day ${e.date} has no picture`, badAnswer(NAME));
}

/** Text from the API without its stray line breaks and spaces (`copyright` often has some). */
export const tidy = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
