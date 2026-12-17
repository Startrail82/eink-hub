import { tr, type Lang } from '../../i18n.js';
import { badAnswer, httpFailure, networkFailure, ServiceError, type Translation } from '../errors.js';

export const API_URL = 'https://api.unsplash.com';
/** Most photos `/photos/random` gives in one call: a whole batch costs one request of the hourly limit. */
export const MAX_BATCH = 30;
const NAME = 'Unsplash';

/** Where a collection's photos come from: an Unsplash topic, an Unsplash collection, or search words. */
export type UnsplashMode = 'topic' | 'collection' | 'search';
/** The orientation asked of Unsplash; none takes any. */
export type UnsplashOrientation = 'landscape' | 'portrait';

/** One photo, with only the fields the hub uses. */
export interface UnsplashPhoto {
  id: string;
  description?: string | null;
  alt_description?: string | null;
  urls: { raw: string; full?: string };
  links: { html?: string; download_location: string };
  user: { name?: string; username?: string };
  location?: { name?: string | null } | null;
}

async function get(key: string, url: string, timeout: number): Promise<Response> {
  try {
    return await fetch(url, {
      // The photos themselves (images.unsplash.com) need no key.
      headers: { ...(key ? { authorization: `Client-ID ${key}` } : {}), 'accept-version': 'v1', 'user-agent': 'eink-hub' },
      signal: AbortSignal.timeout(timeout),
      redirect: 'follow',
    });
  } catch (err) {
    const e = err as Error;
    throw new ServiceError('unsplash', `${NAME}: ${e.name === 'TimeoutError' ? 'no answer in time' : ((e.cause as Error | undefined)?.message ?? e.message)}`, networkFailure(NAME, err));
  }
}

/**
 * What an error status means: a wrong key answers 401; a key out of calls answers 403 with "Rate Limit
 * Exceeded" (a demo key gets 50 an hour), or 429.
 */
function failure(status: number, body: string): Translation {
  if (status === 429 || (status === 403 && /rate limit/i.test(body))) return { key: 'unsplash_rate_limited' };
  return httpFailure(NAME, status);
}

/** The JSON answer of an API call; a failure as a ServiceError the user can read (`notFound` for a 404). */
async function call<T>(key: string, pathAndQuery: string, notFound?: Translation): Promise<T> {
  const res = await get(key, `${API_URL}${pathAndQuery}`, 20_000);
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    const t = res.status === 404 && notFound ? notFound : failure(res.status, body);
    throw new ServiceError('unsplash', `${NAME} answered ${res.status}${body ? `: ${body}` : ''}`, t);
  }
  try {
    return (await res.json()) as T;
  } catch {
    throw new ServiceError('unsplash', `${NAME} returned something that is not JSON`, badAnswer(NAME));
  }
}

/** A pasted address of a topic (`unsplash.com/es/t/nature`) or a collection (`unsplash.com/collections/1580860/ocean`). */
const ADDRESS = /unsplash\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(t|topics|collections)\/([^/?#\s]+)/i;

/**
 * What to ask for, from what was typed: a slug or id (`nature`, `1580860`), search words, or a
 * pasted address. An address says itself whether it is a topic or a collection, and that wins over
 * the mode chosen: a topic's address taken as a collection would name no collection, and Unsplash
 * answers a collection it doesn't know with random photos of anything.
 */
export function refOf(mode: UnsplashMode, value: string): { mode: UnsplashMode; ref: string } {
  const v = value.trim();
  const m = ADDRESS.exec(v);
  if (m) return { mode: m[1].toLowerCase() === 'collections' ? 'collection' : 'topic', ref: decodeURIComponent(m[2]) };
  return { mode, ref: mode === 'search' ? v : v.replace(/^\/+|\/+$/g, '') };
}

/** A topic or a collection as `/photos/random` takes it (by id), and how many pictures it holds. */
export interface UnsplashRef {
  id: string;
  total?: number;
}

/**
 * The id of a topic, by its slug or id (`/photos/random` takes ids only); one Unsplash doesn't have
 * answers 404.
 */
export async function topicId(key: string, ref: string): Promise<UnsplashRef> {
  const t = await call<{ id?: string; total_photos?: number }>(key, `/topics/${encodeURIComponent(ref)}`, { key: 'unsplash_topic_not_found', vars: { name: ref } });
  if (!t?.id) throw new ServiceError('unsplash', `${NAME}: topic ${ref} has no id`, badAnswer(NAME));
  return { id: t.id, total: typeof t.total_photos === 'number' ? t.total_photos : undefined };
}

/**
 * The id of a collection, checked: `/photos/random` answers a collection it doesn't know with random
 * photos of anything, instead of an error.
 */
export async function collectionId(key: string, ref: string): Promise<UnsplashRef> {
  const c = await call<{ id?: string | number }>(key, `/collections/${encodeURIComponent(ref)}`, { key: 'unsplash_collection_not_found', vars: { name: ref } });
  if (c?.id === undefined || c.id === '') throw new ServiceError('unsplash', `${NAME}: collection ${ref} has no id`, badAnswer(NAME));
  return { id: String(c.id) };
}

function photoList(data: unknown): UnsplashPhoto[] {
  const list = Array.isArray(data) ? data : [data];
  if (!list.every((p) => p && typeof p === 'object' && typeof (p as UnsplashPhoto).id === 'string' && (p as UnsplashPhoto).urls?.raw)) {
    throw new ServiceError('unsplash', `${NAME} returned something that is not a list of photos`, badAnswer(NAME));
  }
  return list as UnsplashPhoto[];
}

/**
 * Up to `count` random pictures of a topic (by id), a collection (by id) or a search. `/photos/random`
 * leaves illustrations out, and answers 404 ("No photos found") when there is nothing else: an
 * illustration topic is then listed (`/topics/:id/photos` does give illustrations) from a random page,
 * which `total` (the topic's count) bounds. `name` is what the user typed, for the message when
 * there is nothing at all.
 */
export async function randomPhotos(
  key: string,
  q: { mode: UnsplashMode; ref: string; name?: string; total?: number; orientation?: UnsplashOrientation; count: number },
): Promise<UnsplashPhoto[]> {
  const count = Math.min(MAX_BATCH, Math.max(1, q.count));
  const none: Translation = { key: 'unsplash_no_photos', vars: { name: q.name ?? q.ref } };
  const params = new URLSearchParams({ count: String(count) });
  if (q.mode === 'topic') params.set('topics', q.ref);
  else if (q.mode === 'collection') params.set('collections', q.ref);
  else if (q.ref) params.set('query', q.ref);
  if (q.orientation) params.set('orientation', q.orientation);
  try {
    return photoList(await call<unknown>(key, `/photos/random?${params}`, none));
  } catch (err) {
    if (q.mode !== 'topic' || (err as ServiceError).key !== 'unsplash_no_photos') throw err;
  }
  const pages = Math.max(1, Math.floor((q.total ?? 0) / MAX_BATCH));
  const page = 1 + Math.floor(Math.random() * pages);
  let list = await topicPage(key, q.ref, page, q.orientation);
  // An orientation leaves fewer pictures than the topic's count: a page past them comes back empty.
  if (!list.length && page > 1) list = await topicPage(key, q.ref, 1, q.orientation);
  if (!list.length) throw new ServiceError('unsplash', `${NAME}: topic ${q.ref} gave no pictures`, none);
  return shuffle(list).slice(0, count);
}

async function topicPage(key: string, id: string, page: number, orientation?: UnsplashOrientation): Promise<UnsplashPhoto[]> {
  const params = new URLSearchParams({ per_page: String(MAX_BATCH), page: String(page) });
  if (orientation) params.set('orientation', orientation);
  const data = await call<unknown>(key, `/topics/${encodeURIComponent(id)}/photos?${params}`);
  return Array.isArray(data) && data.length ? photoList(data) : [];
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Check a key with a cheap call. */
export async function checkKey(key: string): Promise<void> {
  await call<unknown>(key, '/topics?per_page=1');
}

/** The address of the photo no larger than `side` pixels on its longer side, as a JPEG (Unsplash's image service scales it). */
export function sizedUrl(raw: string, side: number): string {
  const u = new URL(raw);
  u.searchParams.set('w', String(side));
  u.searchParams.set('h', String(side));
  u.searchParams.set('fit', 'max');
  u.searchParams.set('fm', 'jpg');
  u.searchParams.set('q', '85');
  return u.toString();
}

/** The photo, at most `side` pixels on its longer side. */
export async function downloadPhoto(p: UnsplashPhoto, side: number): Promise<Buffer> {
  const res = await get('', sizedUrl(p.urls.raw, side), 60_000);
  if (!res.ok) throw new ServiceError('unsplash', `${NAME}: photo ${p.id} answered ${res.status}`, httpFailure(NAME, res.status));
  if (!(res.headers.get('content-type') ?? 'image/').startsWith('image/')) {
    throw new ServiceError('unsplash', `${NAME}: photo ${p.id} is not an image`, badAnswer(NAME));
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Tell Unsplash the photo is used, as its API guidelines ask (it counts the photo's downloads for the
 * photographer). The address already carries the photo's id; it needs the key like any API call.
 */
export async function trackDownload(key: string, p: UnsplashPhoto): Promise<void> {
  const res = await get(key, p.links.download_location, 20_000);
  if (!res.ok) throw new ServiceError('unsplash', `${NAME}: download of ${p.id} not counted (${res.status})`, failure(res.status, ''));
}

const tidy = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const upperFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * What the plate shows: the photo's description (else the one written for the blind) as the title,
 * where it was taken as the text, and the photographer ("Photo by Name (@user) on Unsplash", in the
 * hub's language), which Unsplash asks to credit.
 */
export function plateText(p: UnsplashPhoto, lang: Lang): { title: string; description: string; credit: string } {
  const name = tidy(p.user?.name) || tidy(p.user?.username);
  const user = tidy(p.user?.username);
  return {
    title: upperFirst(tidy(p.description) || tidy(p.alt_description)),
    description: tidy(p.location?.name),
    credit: name ? tr(lang, 'unsplash_credit', { name: user && user !== name ? `${name} (@${user})` : name }) : 'Unsplash',
  };
}
