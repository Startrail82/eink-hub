import { badAnswer, httpFailure, networkFailure, ServiceError } from '../errors.js';

/**
 * Google Photos has no API that reads a user's albums any more (since March 2025 the Library API only
 * sees what the app uploaded, and the Picker API needs someone to pick by hand each time). A public
 * shared album ("anyone with the link") is a web page, though: it has the first 300 photos, and asks
 * Google for the rest as you scroll. The hub reads that page and asks for the rest the same way, so a
 * change to Google's page can break this. The page reading is FrameOS's Google Photos app's approach.
 */
export const PHOTO_HOST = 'https://lh3.googleusercontent.com/';
/** Google answers a plain client with a page without the photos: ask as a desktop browser does. */
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const NAME = 'Google Photos';
/** A copy no larger than this on its longest side, when the original is not a picture the hub reads (HEIC). */
export const FALLBACK_SIZE = 3840;

/** The shared album addresses Google gives: the short link, or the page it leads to. */
const SHARE_URL = /^https:\/\/(photos\.app\.goo\.gl\/[\w-]+|photos\.google\.com\/(u\/\d+\/)?share\/[\w-]+)/;

/** Whether `url` looks like the link of a shared album. */
export const isShareUrl = (url: string) => SHARE_URL.test(url.trim());

async function get(url: string, timeout: number, accept: string): Promise<Response> {
  try {
    return await fetch(url, { headers: { 'user-agent': USER_AGENT, accept }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  } catch (err) {
    const e = err as Error;
    throw new ServiceError('gphotos', `${NAME}: ${e.name === 'TimeoutError' ? 'no answer in time' : ((e.cause as Error | undefined)?.message ?? e.message)}`, networkFailure(NAME, err));
  }
}

/** A photo of a shared album: its path on `PHOTO_HOST`, its size and when it was taken, when Google says. */
export interface AlbumPhoto {
  path: string;
  width?: number;
  height?: number;
  /** When it was taken, as wall-clock time read as UTC (as the hub keeps EXIF dates). */
  takenAt?: number;
}

/** The album's photos read from its page's data, and how to ask for the next page of them. */
interface AlbumPage {
  photos: AlbumPhoto[];
  /** Google sends the photos 300 at a time: the token for the next page; none on the last one. */
  next?: string;
}

/** How the album page asks Google for its photos: the call's id and its arguments (album id, page token, key). */
interface AlbumRequest {
  rpc: string;
  args: unknown[];
}

/** Where the page asks for more photos as you scroll: the album pages are calls to this. */
export const BATCH_URL = 'https://photos.google.com/_/PhotosUi/data/batchexecute';
/** No more than this many pages (300 photos each) are read, whatever the album. */
export const MAX_PAGES = 50;

/** The path of a photo address on `PHOTO_HOST`, without its size options; none for another address. */
function photoPath(url: unknown): string | undefined {
  if (typeof url !== 'string' || !url.startsWith(PHOTO_HOST)) return undefined;
  const p = url.slice(PHOTO_HOST.length).split('=')[0];
  return p.length > 60 && (p.startsWith('pw/') || p.includes('AF1Qip')) ? p : undefined;
}

/**
 * One page of photos in Google's data (`[_, items, nextToken, album, …]`). An item is
 * `[id, [url, width, height, …], takenAt (ms, UTC), _, utcOffset (ms), …]`.
 */
function readPage(data: unknown): AlbumPage | undefined {
  if (!Array.isArray(data) || !Array.isArray(data[1])) return undefined;
  const photos: AlbumPhoto[] = [];
  for (const item of data[1] as unknown[]) {
    if (!Array.isArray(item) || !Array.isArray(item[1])) continue;
    const [url, width, height] = item[1] as unknown[];
    const p = photoPath(url);
    if (!p) continue;
    const photo: AlbumPhoto = { path: p };
    if (typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) Object.assign(photo, { width, height });
    if (typeof item[2] === 'number' && item[2] > 0) photo.takenAt = item[2] + (typeof item[4] === 'number' ? item[4] : 0);
    photos.push(photo);
  }
  return { photos, next: typeof data[2] === 'string' && data[2] ? data[2] : undefined };
}

/** The JSON value that starts at `from` in `text` (a balanced `[…]`), skipping over strings. */
function jsonAt(text: string, from: number): unknown {
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') {
      if (--depth === 0) return JSON.parse(text.slice(from, i + 1));
    }
  }
  throw new Error('unterminated');
}

/** The first page of photos in the album page's data (`ds:1`), and the call that asks for the next ones. */
export function readAlbumPage(html: string): { page?: AlbumPage; request?: AlbumRequest } {
  let page: AlbumPage | undefined;
  let request: AlbumRequest | undefined;
  try {
    const at = html.indexOf("AF_initDataCallback({key: 'ds:1'");
    const data = at >= 0 ? html.indexOf('data:', at) : -1;
    if (data >= 0) page = readPage(jsonAt(html, data + 'data:'.length));
  } catch {
    page = undefined;
  }
  const req = /'ds:1'\s*:\s*\{id:'(\w+)'[^}]*?request:(\[[^\]]*\])/.exec(html);
  if (req) {
    try {
      const args = JSON.parse(req[2]) as unknown[];
      if (typeof args[0] === 'string') request = { rpc: req[1], args };
    } catch {
      request = undefined;
    }
  }
  return { page, request };
}

const PATH = /[\w\-/=.\\]*/y;
/** What follows a photo's address in the page's data: its width and height, when Google gives them. */
const SIZE = /\\?",(\d+),(\d+)/y;

/**
 * The photos of a shared album page found by their addresses alone, in page order and once each, with
 * their size when it follows the address. For a page whose data the hub cannot read. Short paths are
 * the owner's and viewers' avatars.
 */
export function extractPhotos(html: string): AlbumPhoto[] {
  const photos = new Map<string, AlbumPhoto>();
  for (let i = html.indexOf(PHOTO_HOST); i >= 0; i = html.indexOf(PHOTO_HOST, i)) {
    PATH.lastIndex = i += PHOTO_HOST.length;
    const raw = PATH.exec(html)?.[0] ?? '';
    i += raw.length;
    const p = raw
      .replace(/\\+$/, '')
      .replace(/\\u003d/g, '=')
      .replace(/\\u0026/g, '&')
      .replace(/\\\//g, '/')
      .split('=')[0];
    if (p.length <= 60 || !(p.startsWith('pw/') || p.includes('AF1Qip'))) continue;
    SIZE.lastIndex = i;
    const size = SIZE.exec(html);
    const photo = photos.get(p) ?? { path: p };
    if (size && !photo.width) Object.assign(photo, { width: +size[1], height: +size[2] });
    photos.set(p, photo);
  }
  return [...photos.values()];
}

/**
 * The next page of the album, as the album page asks for it when you scroll: a `batchexecute` call
 * with the page token in place of the second argument. Its answer is lines of JSON, after a `)]}'`
 * guard; the page is the JSON text inside the `wrb.fr` line.
 */
export async function fetchNextPage(request: AlbumRequest, token: string): Promise<AlbumPage> {
  const args = [...request.args];
  args[1] = token;
  const query = new URLSearchParams({ rpcids: request.rpc, 'source-path': `/share/${args[0]}`, hl: 'en', rt: 'c' });
  const body = new URLSearchParams({ 'f.req': JSON.stringify([[[request.rpc, JSON.stringify(args), null, 'generic']]]) });
  let res: Response;
  try {
    res = await fetch(`${BATCH_URL}?${query}`, {
      method: 'POST',
      headers: { 'user-agent': USER_AGENT, 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    const e = err as Error;
    throw new ServiceError('gphotos', `${NAME}: ${e.name === 'TimeoutError' ? 'no answer in time' : ((e.cause as Error | undefined)?.message ?? e.message)}`, networkFailure(NAME, err));
  }
  if (!res.ok) throw new ServiceError('gphotos', `${NAME} answered ${res.status} for more of the album`, httpFailure(NAME, res.status));
  const text = await res.text();
  for (const line of text.split('\n')) {
    if (!line.startsWith('[["wrb.fr"')) continue;
    try {
      const page = readPage(JSON.parse((JSON.parse(line) as unknown[][])[0][2] as string));
      if (page) return page;
    } catch {
      break;
    }
  }
  throw new ServiceError('gphotos', `${NAME} answered something unexpected for more of the album`, badAnswer(NAME));
}

/**
 * The photos of the shared album at `url`: the first 300 from its page, the rest page by page as the
 * page itself asks for them. A page whose data the hub cannot read gives the photos its addresses show.
 */
export async function fetchAlbum(url: string): Promise<AlbumPhoto[]> {
  const res = await get(url.trim(), 60_000, 'text/html');
  if (!res.ok) throw new ServiceError('gphotos', `${NAME} answered ${res.status} for the shared album`, httpFailure(NAME, res.status));
  const html = await res.text();
  const { page, request } = readAlbumPage(html);
  const photos = page?.photos.length ? [...page.photos] : extractPhotos(html);
  if (!photos.length) throw new ServiceError('gphotos', 'No photos on the shared album page', { key: 'gphotos_no_photos' });
  let next = page?.next;
  for (let n = 1; next && request && n < MAX_PAGES; n++) {
    const more = await fetchNextPage(request, next);
    photos.push(...more.photos);
    next = more.next;
  }
  // Once each, in album order.
  const seen = new Set<string>();
  return photos.filter((p) => !seen.has(p.path) && seen.add(p.path));
}

/** A downloaded photo: its bytes and the file extension for its type. */
export interface GPhoto {
  buf: Buffer;
  ext: string;
}

const EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/heic': '.heic', 'image/heif': '.heif' };

async function download(url: string): Promise<GPhoto | undefined> {
  const res = await get(url, 120_000, 'image/*,*/*');
  if (!res.ok) throw new ServiceError('gphotos', `${NAME} answered ${res.status} for a photo`, httpFailure(NAME, res.status));
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  // A video of the album: not a picture for a Canvas.
  if (type && !type.startsWith('image/')) {
    await res.body?.cancel();
    return undefined;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new ServiceError('gphotos', `${NAME} sent an empty photo`, badAnswer(NAME));
  return { buf, ext: EXT[type] ?? '.jpg' };
}

/**
 * The photo at `path` as it was uploaded (`=d`, with its EXIF date and place); none for a video.
 * `sized` asks for a JPEG copy instead, for an original the hub cannot read.
 */
export const downloadPhoto = (path: string, sized = false) =>
  download(`${PHOTO_HOST}${path}=${sized ? `w${FALLBACK_SIZE}-h${FALLBACK_SIZE}-no` : 'd'}`);
