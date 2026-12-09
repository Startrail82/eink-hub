import path from 'node:path';
import type { Lang } from '../../i18n.js';
import { badAnswer, httpFailure, networkFailure, ServiceError } from '../errors.js';

/** Wikimedia's feed of featured content: `{lang}/featured/{yyyy}/{mm}/{dd}`, whose `image` is the Commons picture of the day. */
export const FEED_URL = 'https://api.wikimedia.org/feed/v1/wikipedia';
/** The first day the feed has (it answers 404 for earlier days). */
export const FIRST_DAY = '2016-01-01';
/**
 * Width of the copy asked of Commons for a larger picture. Commons only makes copies at a few standard
 * widths (1280, 1920, 3840…): 1920 is enough for any panel, and a few MB at most.
 */
export const THUMB_WIDTH = 1920;
/** Wikimedia asks automated clients to say who they are. */
const USER_AGENT = 'eink-hub (https://github.com/yayitazale/eink-hub)';
const NAME = 'Wikimedia Commons';

/** One day's picture of the day, as the hub uses it. */
export interface CommonsDay {
  /** The day, YYYY-MM-DD (Commons' day is in UTC). */
  date: string;
  /** The file's name on Commons, without `File:`. */
  file: string;
  /** The original: its address and size. */
  original: { url: string; width: number; height: number };
  /** A smaller copy made by Commons (a PNG for a drawing, a JPEG for a TIFF). */
  thumbUrl?: string;
  artist: string;
  /** The licence's short name, e.g. `CC BY-SA 4.0`. */
  license: string;
  description: string;
  /** The language `description` came in: the one asked for, or English when Commons has none. */
  descriptionLang: string;
  /** Short captions of the file in other languages, by language code (`fr`, `zh-hant`). */
  captions: Record<string, string>;
  /** The file's page on Commons. */
  filePage?: string;
}

interface FeedImage {
  title?: string;
  image?: { source?: string; width?: number; height?: number };
  thumbnail?: { source?: string };
  artist?: { text?: string };
  license?: { type?: string };
  description?: { text?: string; lang?: string };
  structured?: { captions?: Record<string, string> };
  file_page?: string;
}

/** The Wikipedia whose feed has the descriptions in the hub's language (`zh-TW` has none of its own). */
export const wikiLang = (lang: Lang): string => (lang === 'zh-TW' ? 'zh' : lang);

/** The caption languages that match the hub's language, best first. */
const captionLangs = (lang: Lang): string[] => (lang === 'zh-TW' ? ['zh-hant', 'zh-tw', 'zh'] : lang === 'zh' ? ['zh-hans', 'zh-cn', 'zh'] : [lang]);

async function get(url: string, timeout: number): Promise<Response> {
  try {
    return await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  } catch (err) {
    const e = err as Error;
    throw new ServiceError('commons', `${NAME}: ${e.name === 'TimeoutError' ? 'no answer in time' : ((e.cause as Error | undefined)?.message ?? e.message)}`, networkFailure(NAME, err));
  }
}

/** Text without its stray line breaks and spaces. */
export const tidy = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** The picture of the day of `day` (YYYY-MM-DD), with its description in `lang` when Commons has it; none when the feed has no picture that day. */
export async function fetchFeatured(lang: Lang, day: string): Promise<CommonsDay | undefined> {
  const res = await get(`${FEED_URL}/${wikiLang(lang)}/featured/${day.replaceAll('-', '/')}`, 20_000);
  // A day out of the feed's range (before 2016, or not yet there).
  if (res.status === 404) return undefined;
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    throw new ServiceError('commons', `${NAME} answered ${res.status}${body ? `: ${body}` : ''}`, httpFailure(NAME, res.status));
  }
  let data: { image?: FeedImage };
  try {
    data = (await res.json()) as { image?: FeedImage };
  } catch {
    throw new ServiceError('commons', `${NAME} returned something that is not JSON`, badAnswer(NAME));
  }
  const img = data?.image;
  if (!img?.image?.source || !img.title) return undefined;
  return {
    date: day,
    file: img.title.replace(/^File:/, ''),
    original: { url: img.image.source, width: img.image.width ?? 0, height: img.image.height ?? 0 },
    thumbUrl: img.thumbnail?.source,
    artist: tidy(img.artist?.text),
    license: tidy(img.license?.type),
    description: tidy(img.description?.text),
    descriptionLang: img.description?.lang ?? '',
    captions: img.structured?.captions ?? {},
    filePage: img.file_page,
  };
}

/** The file's extension, lower case. */
const extOf = (d: CommonsDay) => path.extname(d.file).toLowerCase();
/** Files the hub can take as they are. */
const RASTER = /^\.(jpe?g|png|webp|gif)$/;

/**
 * Whether a day is a picture the hub can show: not a video or a sound (Commons has a few of those).
 * A drawing or a TIFF only through Commons' copy, so only when the feed gives one.
 */
export const isPicture = (d: CommonsDay) => RASTER.test(extOf(d)) || (/^\.(tiff?|svg)$/.test(extOf(d)) && !!d.thumbUrl);

/** Commons' copy of the picture `width` pixels wide (its address names the width: `…/960px-Name.jpg`). */
export function thumbAt(url: string, width = THUMB_WIDTH): string {
  // The first `NNNpx-` of the last part; a TIFF's copy has a prefix (`lossy-page1-960px-…`).
  return url.replace(/(\/[^/]*?)\d+px-([^/]*)$/, `$1${width}px-$2`);
}

/**
 * The addresses to download, best first: the original when it is a picture of a sensible size, else
 * Commons' copy at THUMB_WIDTH (always for a drawing or a TIFF), with the original as a fallback.
 */
export function pictureUrls(d: CommonsDay): string[] {
  const raster = RASTER.test(extOf(d));
  const thumb = d.thumbUrl ? thumbAt(d.thumbUrl.split('?')[0]) : undefined;
  if (raster && d.original.width > 0 && d.original.width <= THUMB_WIDTH) return [d.original.url];
  return [thumb, raster ? d.original.url : undefined].filter((u): u is string => !!u);
}

const EXT_OF_TYPE: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

/** The day's picture and the extension of what came (a drawing comes as a PNG). */
export async function downloadPicture(d: CommonsDay): Promise<{ buf: Buffer; ext: string }> {
  let last: unknown;
  for (const url of pictureUrls(d)) {
    try {
      const res = await get(url, 60_000);
      if (!res.ok) throw new ServiceError('commons', `${NAME}: the picture of ${d.date} answered ${res.status}`, httpFailure(NAME, res.status));
      const type = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim().toLowerCase();
      if (!type.startsWith('image/')) throw new ServiceError('commons', `${NAME}: the picture of ${d.date} is not an image`, badAnswer(NAME));
      return { buf: Buffer.from(await res.arrayBuffer()), ext: EXT_OF_TYPE[type] ?? '.jpg' };
    } catch (err) {
      last = err;
    }
  }
  throw last ?? new ServiceError('commons', `${NAME}: the day ${d.date} has no picture`, badAnswer(NAME));
}

/**
 * A title from the file's name: without its extension, underscores, a leading counter
 * (`013 White-throated…`) or a trailing author (`… Photo by Giles Laurent`, `… by Jane`), which
 * the credit already names. A name that would be left empty stays as it was.
 */
export function fileTitle(file: string): string {
  const name = tidy(file.replace(/\.[a-z0-9]+$/i, '').replaceAll('_', ' '));
  const short = name
    // A counter of a series, not a year (`2014 Kłodzko` keeps its year).
    .replace(/^\d{1,3}\s*[-–.]?\s+(?=\D)/, '')
    // "Photo by …", or "by …" after a dash, comma or bracket; not a "by" of the title itself ("Stand by Me").
    .replace(/(?:\s+(?:photo(?:graph)?|picture|image)\s+(?:taken\s+)?by|\s*[,(–-]\s*by)\s+[^,()]+\)?$/i, '')
    .trim();
  return short || name;
}

/**
 * What the plate shows: the file's name as the title, the description in the hub's language (else its
 * caption in that language, else the English description), and the author with the licence, which
 * the licences ask for.
 */
export function plateText(d: CommonsDay, lang: Lang): { title: string; description: string; credit: string } {
  const title = fileTitle(d.file);
  const wanted = captionLangs(lang);
  const caption = wanted.map((l) => tidy(d.captions[l])).find(Boolean);
  const inLang = d.descriptionLang === wikiLang(lang) && lang !== 'zh-TW';
  const description = (inLang ? d.description : caption || d.description) ?? '';
  const credit = [d.artist, d.license].filter(Boolean).join(' · ');
  return { title, description, credit };
}
